'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { runInNewContext } = require('node:vm');
const { dayStart } = require('../lib/game-day.mjs');
const { priceSign, planDetail } = require('../astro/src/scripts/vip-price.js');
const source = file => fs.readFileSync('astro/src/' + file, 'utf8')
    .replace(/^import .+$/gm, '').replaceAll('export function', 'function');

test('a new VIP sees the password prompt on a visible result once per local day, across visits', async () => {
    const store = new Map();
    const user = { id: 'one', vip: true, needsPassword: true, createdAt: new Date() };
    let day = 10, visible = false, offers = 0;
    const load = () => runInNewContext(source('scripts/after-round.js')
        .replace('export async function', 'async function').replace("import('./safe-name.js')", 'Promise.resolve({ safeName: prompt })') + '\nafterRound', {
        window: { ABS_USER: user }, dayNumber: () => day, prompt: () => { if (visible) offers++; },
        localStorage: { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) },
        document: { querySelector: () => null, createElement: () => ({ dataset: {}, getClientRects: () => visible ? [{}] : [], remove() {} }) }
    });
    const anchor = { isConnected: true, after() {} };
    const finish = load();
    await finish(anchor);
    assert.equal(store.size, 0);
    visible = true;
    await finish(anchor);
    await finish(anchor);
    await load()(anchor);
    assert.equal(offers, 1);
    day++;
    await finish(anchor);
    assert.equal(offers, 2);
    delete user.needsPassword;
    day++;
    await load()(anchor);
    assert.equal(offers, 2);
});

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
        ...require('../astro/src/lib/vip-tap.mjs'),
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
    pending.resolve({ ok: true, body: { data: { link: 'https://buy.stripe.com/test?client_reference_id=' + 'a'.repeat(24) } } });
    await paid;
    assert.deepEqual(events, ['vip_tap_month', 'vip_handoff_month']);
    assert.equal(offer.buy.disabled, true);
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
            ...require('../lib/allowance.mjs'), dayStart, say: require('../astro/src/lib/tongue.mjs').say, tongue: () => 'en',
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

test('a guest’s closest win stands on the door with the number of animals, and without one the level stays', async () => {
    const roster = [{ s: 'sun-bear', n: 'Sun Bear', i: '/sun-bear.webp' }, { s: 'leopard', n: 'Leopard', i: '/leopard.webp' }];
    const two = [{ slug: 'leopard', rim: 'gold' }, { slug: 'sun-bear', rim: 'bronze' }];
    const code = source('scripts/round-wall.js')
        .replace(/async function wallLanguage[\s\S]*?export async function/, 'async function wallLanguage() {}\nasync function')
        .replace("await import('./join-form.js')", 'await Promise.resolve({ openLimit: async () => {} })')
        .replace("await import('./extreme-keeps.js')", 'await Promise.resolve({ comeAlong: along })');
    for (const [all, list, back, said, badge] of [
        [[], roster, '/extreme-diff#continue-17'],
        [two.slice(0, 1), roster, '/extreme-diff#continue-17', 'Your Leopard, 733 BattlePoints and 153 XP come with you.', ''],
        [two, roster, '/extreme-diff#continue-17', 'Your 2 animals, 733 BattlePoints and 153 XP come with you.', 2],
        [two, [], '/extreme-diff#continue-17'],
        [null, roster, '/extreme-diff#continue-17'],
        [two, roster, '/one-ton#more']
    ]) {
        const elements = {};
        const get = key => elements[key] ||= {
            dataset: {}, classList: { add() {}, remove() {} }, append() {}, after() {}, remove() {}, prepend() {}, removeAttribute() {},
            querySelector: child => get(key + ' ' + child), querySelectorAll: () => []
        };
        const tile = get('card [data-free-round] .door-level');
        Object.assign(tile, { className: 'door-level', firstElementChild: { src: '/level.webp' } });
        const { say } = require('../astro/src/lib/tongue.mjs');
        const show = runInNewContext(code + '\nshowDoors', {
            document: { createElement: get }, prices: '', styles: '', dayStart, say, tongue: () => 'en', named: animals => animals,
            ...require('../lib/allowance.mjs'), matchMedia: () => ({ matches: true }), watchRound: () => () => {},
            loadAnimalIndex: async () => list,
            along(today) { assert.equal(today, 1); assert.notEqual(back, '/one-ton#more'); if (!all) throw new Error('broken'); return all; }
        });
        const here = { guest: true, back };
        let drawn = 0;
        await show(here, get('card'), {}, 1, 'You were cooking.', null, () => {}, () => {}, () => {
            drawn++;
            assert.equal(here.says?.({ bp: '733', xp: '153' }), said, 'the line is right the first time it is drawn');
        });
        assert.equal(drawn, 1);
        assert.equal(here.badge, badge);
        assert.equal(get('card [data-free-round]').hidden, false);
        assert.deepEqual([tile.className, tile.firstElementChild.src], said ? ['door-level won gold', '/leopard.webp'] : ['door-level', '/level.webp']);
        here.close();
        assert.deepEqual([tile.className, tile.firstElementChild.src], ['door-level', '/level.webp'], 'the next wall starts with the medal');
    }
});

test('the animal somebody came to take stays in sight at the limit, and only while it can be taken', async () => {
    const code = source('scripts/round-wall.js')
        .replace(/async function wallLanguage[\s\S]*?export async function/, 'async function wallLanguage() {}\nasync function')
        .replace("await import('./join-form.js')", 'await Promise.resolve({ openLimit: async () => {} })')
        .replace("await import('./extreme-keeps.js')", 'await Promise.resolve({ comeAlong: () => [{ slug: "leopard", rim: "gold" }] })');
    const take = { slug: 'ostrich', open: true, from: 'rhino_szn', animal: { n: 'Ostrich', i: '/ostrich.webp' } };
    for (const [guest, wanted, back, aimed] of [
        [true, take, '/extreme-diff#take-ostrich', true],
        [false, take, '/extreme-diff#take-ostrich', true],
        [true, Promise.resolve(take), '/extreme-diff#take-ostrich', true],
        [true, Promise.resolve(undefined), '/extreme-diff#take-ostrich'],
        [true, new Promise(() => {}), '/extreme-diff#take-ostrich'],
        [true, { ...take, open: false }, '/extreme-diff#take-ostrich'],
        [true, take, '/extreme-diff#continue-17'],
        [true, take, '/one-ton#more']
    ]) {
        const elements = {};
        const get = key => elements[key] ||= {
            dataset: {}, classList: { add() {}, remove() {} }, append() {}, after() {}, remove() {}, prepend() {}, removeAttribute() {}, getAttribute() {}, replaceWith() {},
            replaceChildren(...parts) { this.textContent = parts.join(''); }, querySelector: child => get(key + ' ' + child), querySelectorAll: () => []
        };
        const tile = get('card [data-free-round] .door-level');
        Object.assign(tile, { className: 'door-level', firstElementChild: { src: '/level.webp' } });
        const show = runInNewContext(code + '\nshowDoors', {
            document: { createElement: get }, prices: '', styles: '', dayStart, say: require('../astro/src/lib/tongue.mjs').say, tongue: () => 'en', named: animals => animals,
            ...require('../lib/allowance.mjs'), DARE: false, matchMedia: () => ({ matches: true }), watchRound: () => () => {}, foreverPrice: async () => '', priceLabel: () => ({ dataset: {} }),
            loadAnimalIndex: async () => [{ s: 'leopard', n: 'Leopard', i: '/leopard.webp' }], aimWords: one => ['words for ', one.slug, ' from ', one.from],
            setTimeout: run => setImmediate(run)
        });
        const here = { guest, back };
        await show(here, Object.assign(get('card'), { wanted }), {}, 1, 'You were cooking.', null, () => {}, () => {}, () => {});
        assert.equal(get('card [data-limit-title]').textContent, aimed ? 'words for ostrich from rhino_szn' : 'You were cooking.');
        if (!guest) continue;
        assert.equal(here.badge, back === '/one-ton#more' ? undefined : '');
        assert.deepEqual([tile.className.trim(), tile.firstElementChild.src], back === '/one-ton#more' ? ['door-level', '/level.webp']
            : aimed ? ['door-level won', '/ostrich.webp'] : ['door-level won gold', '/leopard.webp']);
        if (back !== '/one-ton#more') assert.match(here.says({ bp: '733', xp: '153' }), /^Your Leopard, 733/, 'the line under the door stays');
        here.close();
        assert.deepEqual([tile.className, tile.firstElementChild.src], ['door-level', '/level.webp']);
    }
});

test('a guest waits for the displayed name, sends once and uses the same clock without asking for a price', async () => {
    for (const taken of [false, true]) {
        const elements = {};
        const get = key => elements[key] ||= {
            dataset: {}, classList: { add() {} }, append(...parts) { this.parts = parts; },
            before() {}, after() {}, remove() {}, prepend() {}, setAttribute() {},
            querySelector: child => get(key + ' ' + child), querySelectorAll: () => []
        };
        get('card [data-limit-template]').content = { firstElementChild: { cloneNode: () => get('panel') } };
        const events = [], names = [], listeners = {};
        const idea = Promise.withResolvers();
        let ready, entered = 0;
        const code = source('scripts/round-wall.js')
            .replace(/async function wallLanguage[\s\S]*?export async function/, 'async function')
            .replace("await import('./join-form.js')", "await Promise.resolve({ openLimit: mount })");
        const join = source('scripts/join-form.js').replaceAll('export async function', 'async function').replaceAll('export const', 'const')
            .replaceAll('import.meta.env.PUBLIC_ABS_VIP', "'on'");
        const say = require('../astro/src/lib/tongue.mjs').say;
        const show = runInNewContext(join + '\nconst mount = openLimit;\n' + code + '\nshowDoors', {
            document: { createElement: get }, prices: '', styles: '', dayStart, say, tongue: () => 'en',
            ...require('../lib/allowance.mjs'), matchMedia: () => ({ matches: true }), canQuick: () => true,
            joinWords: async () => say, suggestedName: () => idea.promise, offerJoin() {}, keepAsking() {},
            window: {
                addEventListener(type, run) { listeners[type] = run; },
                removeEventListener(type) { delete listeners[type]; }
            },
            watchRound(node, end, paint, done) { assert.equal(end, dayStart(2)); ready = done; },
            measure: name => events.push(name),
            quickStep(user, step, measure) { assert.equal(step, 'made'); measure('quick_made'); },
            async authApi(action, request) {
                if (action === 'name&name=') return { ok: true, body: { ideas: ['SecondHeron'] } };
                assert.equal(action, 'signup');
                assert.equal(request.body.quick, true);
                names.push(request.body.username);
                if (taken && names.length === 1) return { ok: false, body: { error: 'An account with this username already exists' } };
                return { ok: true, body: { success: true, data: { user: {} } } };
            }
        });
        const here = { guest: true, back: '/extreme-diff#continue-17' };
        await show(here, get('card'), {}, 1, 'You were cooking.', null, () => {}, () => { entered++; }, () => {});
        const button = get('card [data-free-round]');
        const caption = button.querySelector('.btn');
        assert.equal(button.hidden, false);
        assert.equal(get('card [data-now-round]').hidden, true);
        assert.equal(button.querySelector('.door-days').textContent, 'No limit for 3 days.');
        const old = button.onclick();
        assert.equal(caption.textContent, 'Creating account…');
        listeners.pageshow({ persisted: true });
        assert.equal(caption.textContent, 'Play now');
        const tap = button.onclick();
        await button.onclick();
        assert.deepEqual(names, []);
        idea.resolve({ ok: true, body: { ideas: ['FirstHeron'] } });
        await Promise.all([old, tap]);
        assert.deepEqual(names, taken ? ['FirstHeron', 'SecondHeron'] : ['FirstHeron']);
        assert.equal(get('b').textContent, names.at(-1));
        assert.equal(entered, 1);
        assert.deepEqual(events, ['quick_made', 'sign_up', 'limit_join']);
        ready();
        assert.equal(get('card [data-limit-guest]').hidden, true);
        assert.equal(get('card [data-continue]').hidden, false);
        assert.equal(get('card [data-continue]').href, '/extreme-diff#play');
        assert.equal(button.onclick, null);
        assert.deepEqual(listeners, {});
    }
});
