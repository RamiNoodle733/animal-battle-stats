'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { runInNewContext } = require('node:vm');
const { dayStart } = require('../lib/game-day.mjs');
const { priceSign, planDetail } = require('../astro/src/scripts/vip-price.js');
const source = file => fs.readFileSync('astro/src/' + file, 'utf8')
    .replace(/^import .+$/gm, '').replaceAll('export function', 'function');

test('clock follows device seconds only in view, catches up on unlock and stops at the next day', () => {
    const end = dayStart(11);
    let now = end - 9167000, timer, intersection, visible, finished = 0;
    const paints = [];
    const document = {
        hidden: false, addEventListener(event, fn) { visible = fn; },
        removeEventListener() { visible = null; }
    };
    const watch = runInNewContext(source('scripts/round-clock.js') + '\nwatchRound', {
        document, Date: { now: () => now }, window: { addEventListener() {}, removeEventListener() {} },
        IntersectionObserver: class {
            constructor(fn) { intersection = isIntersecting => fn([{ isIntersecting }]); }
            observe() {} disconnect() { intersection = null; }
        },
        setTimeout(fn, delay) { timer = { fn, delay }; return timer; },
        clearTimeout() { timer = null; }
    });
    watch({}, end, parts => paints.push(parts.join(':')), () => finished++);
    assert.ok(!timer);
    intersection(true);
    assert.equal(paints.at(-1), '02:32:47');
    assert.equal(timer.delay, 1000);
    now += 1000;
    timer.fn();
    assert.equal(paints.at(-1), '02:32:46');
    document.hidden = true;
    visible();
    assert.equal(timer, null);
    now += 600000;
    assert.equal(paints.length, 2);
    document.hidden = false;
    visible();
    assert.equal(paints.at(-1), '02:22:46');
    intersection(false);
    assert.equal(timer, null);
    now = end - 279;
    intersection(true);
    assert.equal(paints.at(-1), '00:00:01');
    assert.equal(timer.delay, 279);
    now = end;
    timer.fn();
    assert.equal(finished, 1);
    assert.equal(intersection, null);
    assert.equal(visible, null);
    assert.equal(timer, null);
});

test('only dollars with cents split visually, with the exact price still spoken', () => {
    const price = runInNewContext(source('scripts/vip-price.js') + '\npriceLabel', {
        document: { createElement: () => ({ setAttribute(name, value) { this[name] = value; } }) }
    });
    for (const dollars of ['4', '14']) {
        const label = price('$' + dollars + '.99');
        assert.equal(label['aria-label'], '$' + dollars + '.99');
        assert.equal(label.innerHTML, '<i>$</i>' + dollars + '<i>99</i>');
    }
    for (const other of ['$5', '5 €']) assert.equal(price(other).textContent, other);
    assert.equal(planDetail({ plan: 'month', price: '$2.99' }), "10¢ a day. Doesn't renew.");
    assert.equal(planDetail({ plan: 'month', price: '5 €' }), "Doesn't renew.");
});

test('only Forever shows the two stages of the introductory offer', () => {
    const offer = { plan: 'forever', first: 100, price: '$4.99', later: '$9.99' };
    for (const left of [100, 51]) assert.equal(priceSign({ ...offer, left }), 'First 100 people, then $9.99');
    for (const left of [50, 1]) assert.equal(priceSign({ ...offer, left }), left + ' left at $4.99, then $9.99');
    assert.equal(priceSign({ ...offer, left: 0 }), '');
    assert.equal(priceSign({ ...offer, plan: 'friends', left: 1 }), '');
    assert.equal(priceSign({ ...offer, first: 12, left: 7, later: '$8' }), 'First 12 people, then $8');
});

test('the game requests Forever once, ignoring stale prices on failed responses', async () => {
    for (const ok of [false, true]) {
        let requests = 0;
        const price = runInNewContext(source('scripts/forever-price.js') + '\nforeverPrice', {
            async authApi(action) {
                assert.equal(action, 'vip');
                requests++;
                return { ok, body: { data: { offers: [{ plan: 'forever', price: '$7.89' }] } } };
            }
        });
        const first = price();
        assert.equal(price(), first);
        assert.equal(await first, ok ? '$7.89' : '');
        assert.equal(await price(), ok ? '$7.89' : '');
        assert.equal(requests, 1);
    }
});

test('choosing only updates the price, a double tap checks out once and Back restores the choice', async () => {
    const calls = [], events = [], radios = [];
    const offer = {}, me = { username: 'Player' };
    const root = {
        querySelector: selector => selector === '[data-offers]' ? offer : selector === '[data-checkout]' ? offer.buy : {},
        querySelectorAll: () => [offer.buy, ...radios]
    };
    offer.replaceChildren = (_, buy) => { offer.buy = buy; };
    const node = () => ({
        dataset: {}, append() {}, setAttribute() {}, classList: { toggle() {} },
        querySelectorAll: () => radios,
        querySelector() { const input = { parentElement: this }; radios.push(input); return input; }
    });
    let restore;
    const pending = Promise.withResolvers();
    const context = {
        URLSearchParams, document: { querySelector: () => root, createElement: node },
        location: { pathname: '/vip', search: '', hash: '', assign() {} },
        visitor: new Promise(() => {}), user: me,
        addEventListener(event, fn) { if (event === 'pageshow') restore = fn; },
        authApi(action) { calls.push(action); return pending.promise; },
        measure: event => events.push(event)
    };
    const draw = runInNewContext(source('scripts/vip-price.js') + '\n' + source('scripts/vip.js') + '\nme = user; choices', context);
    draw([{ plan: 'month', price: '$2.99' }, { plan: 'forever', price: '$4.99' }], '');
    assert.equal(offer.buy.textContent, 'Get it for $4.99');
    radios[1].checked = false;
    radios[0].checked = true;
    radios[0].onchange();
    assert.equal(offer.buy.textContent, 'Get it for $2.99');
    assert.deepEqual(events, []);
    assert.deepEqual(calls, []);
    const paid = offer.buy.onclick();
    offer.buy.onclick();
    assert.equal(offer.buy.textContent, 'One moment...');
    assert.deepEqual(events, ['vip_tap_month']);
    assert.deepEqual(calls, ['vip&plan=month&first=0']);
    pending.resolve({ ok: true, body: { data: { link: '#paying' } } });
    await paid;
    restore({ persisted: true });
    assert.equal(offer.buy.textContent, 'Get it for $2.99');
    assert.equal(offer.buy.disabled, false);
    assert.equal(radios[0].disabled, false);
});

test('the account wall keeps the trial message, falls back to VIP and offers the daily game at zero', async () => {
    for (const ended of [true, false]) {
        const elements = {};
        const get = key => elements[key] ||= {
            dataset: {}, classList: { add() {} }, append() {},
            getAttribute: () => '/vip?back=here', querySelector: child => get(key + ' ' + child),
            querySelectorAll: () => [], replaceWith(label) { elements[key] = label; }
        };
        let ready;
        const code = source('scripts/round-wall.js').replace(/async function wallLanguage[\s\S]*?export async function/, 'async function');
        const show = runInNewContext(code + '\nshowDoors', {
            document: { createElement: () => ({}) }, prices: '', styles: '',
            TRIAL_DAYS: 3, dayStart, say: require('../astro/src/lib/tongue.mjs').say, tongue: () => 'en',
            matchMedia: () => ({ matches: true }), priceLabel: text => ({ text, dataset: {} }),
            foreverPrice: async () => '',
            watchRound(node, end, paint, done) { assert.equal(end, dayStart(2)); ready = done; }
        });
        await show({ back: '/extreme-diff#continue-1' }, get('card'), {}, 1, 'You were cooking.', ended, () => {});
        assert.equal(get('card [data-limit-text]').textContent, (ended ? 'Your 3 days are over. ' : '') + 'That was your last free round today.');
        assert.equal(get('card [data-amount]').text, 'VIP');
        assert.equal(get('card [data-doors]').hidden, false);
        ready();
        assert.equal(get('card [data-doors]').hidden, true);
        assert.equal(get('card [data-limit-title]').textContent, 'Your new round is here.');
        assert.equal(get('card [data-continue]').href, '/extreme-diff#play');
        assert.equal(get('card [data-continue]').textContent, 'Play');
    }
});
