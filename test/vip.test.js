'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const vip = require('../lib/vip');
const { allowance, answer, counts, startId, TRIAL_DAYS, ACCOUNT, GUEST } = require('../lib/allowance.mjs');
const { dayNumber, dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { EXTRA, newRounds, addRounds } = require('../lib/extreme-pay.mjs');
const tier = (id) => ({ price: id, each: id, id, link: 'https://buy.stripe.com/' + id });
const offers = { month: tier('month'), forever: { first: tier('early'), later: tier('later') }, friends: { first: tier('group'), later: tier('groupLater') } };
const env = { PUBLIC_ABS_VIP: 'on', ABS_VIP_OFFERS: JSON.stringify(offers), ABS_VIP_FIRST: '100', ABS_VIP_WEBHOOK_SECRET: `whsec_${crypto.randomBytes(16).toString('hex')}` };
const settings = vip.vipSettings(env);
const first = dayNumber(Date.UTC(2026, 11, 28));
const player = { createdAt: dayStart(first) };
const now = dayStart(first + TRIAL_DAYS);
const ids = Array.from({ length: 6 }, (_, i) => (i + 1).toString().repeat(24));

test('game days, trial, switch, guests, expiration and exempt games', () => {
    assert.deepEqual([GUEST, ACCOUNT, TRIAL_DAYS, EXTRA.most], [1, 5, 3, ACCOUNT]);
    assert.equal(allowance(null, 0).left, 1);
    assert.equal(allowance(player, 30, now, false).left, null);
    const midday = { createdAt: player.createdAt + 12 * 3600000 };
    assert.equal(allowance(midday, 10, now - 1, true).days, 1);
    assert.equal(allowance(midday, 0, now, true).left, ACCOUNT);
    assert.equal(allowance(midday, ACCOUNT, now, true).left, 0);
    assert.equal(allowance(player, 10, player.createdAt, true).days, 3);
    assert.equal(allowance(player, 10, now - 1, true).days, 1);
    assert.equal(allowance(player, 1, now, true).left, 4);
    for (const until of [null, now + 1, now, now - 1]) {
        const user = { ...player, vip: { n: 1, until } };
        assert.equal(allowance(user, ACCOUNT, now, true, vip.isVip(user, now)).left, !until || until > now ? null : 0);
    }
    for (const mode of ['sent', 'league', 'streamer', 'daily', 'past']) assert.equal(counts(mode), false);
    for (const mode of ['theme', 'extra']) assert.equal(counts(mode), true);
    const used = answer(null, null, 'a', now);
    assert.equal(answer(null, used.save, 'b', now).accepted, false);
    assert.equal(answer(null, used.save, 'b', dayStart(first + TRIAL_DAYS + 1)).accepted, true);
});

test('only the last free day and the next 48 hours carry the server clock and cutoff', t => {
    const { state } = require('../lib/round-access');
    const before = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
    Object.assign(process.env, env);
    t.after(() => { for (const [k, value] of Object.entries(before)) if (value === undefined) delete process.env[k]; else process.env[k] = value; });
    const hour = 3600000;
    const user = { createdAt: new Date(Date.UTC(2026, 11, 28, 21)) };
    const ends = Date.UTC(2026, 11, 31);
    assert.deepEqual(state(user, +user.createdAt), { left: null, days: 3, used: 0 });
    assert.equal(state(user, ends - 24 * hour).ends, undefined);
    assert.deepEqual(state(user, ends - hour), { left: null, days: 1, used: 0, ends, now: ends - hour });
    for (const delta of [0, hour, 48 * hour - 1])
        assert.deepEqual(state(user, ends + delta), { left: ACCOUNT, used: 0, ends, now: ends + delta });
    for (const delta of [48 * hour, 49 * hour])
        assert.deepEqual(state(user, ends + delta), { left: ACCOUNT, used: 0 });
    assert.deepEqual(state({ createdAt: Date.UTC(2026, 11, 27) }, ends), { left: ACCOUNT, used: 0 });
    assert.deepEqual(state({ ...user, vip: { n: 1 } }, ends), { left: null, used: 0 });
    assert.equal(state({ ...user, vipSerial: 1 }, ends).ends, undefined);
    process.env.PUBLIC_ABS_VIP = 'off';
    assert.deepEqual(state(user, ends), { left: null, used: 0 });
});

test('two devices use one account, including retries, with no play beyond the shared balance', async (t) => {
    const User = require('../lib/models/User');
    const { spend } = require('../lib/round-access');
    const before = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
    Object.assign(process.env, env);
    t.after(() => { for (const [k, value] of Object.entries(before)) if (value === undefined) delete process.env[k]; else process.env[k] = value; });
    let clock = now;
    t.mock.method(Date, 'now', () => clock);
    const shared = { ...player };
    const { publicLooks } = require('../lib/player-profile');
    assert.deepEqual(publicLooks({ ...player, vip: { n: 17, until: null, payment: 'hidden' } }),
        { place: null, title: null, frame: null, vip: true, vipNumber: 17 });
    // Emulate Mongo's serialized commit on a shared document.
    let committed = Promise.resolve();
    t.mock.method(User.db, 'transaction', work => (committed = committed.then(() => work({}))));
    t.mock.method(User, 'findById', () => ({ select: () => ({ session: () => shared }) }));
    t.mock.method(User, 'updateOne', (where, edit) => Object.assign(shared, edit.$set));
    const phone = id => spend(ids[0], id, dayNumber(clock), 'african-lion');
    const laptop = id => spend(ids[0], id, dayNumber(clock), 'syrian-hamster');
    const ton = startId('ton', dayNumber(clock));
    const round = startId('extra', 1);
    const spent = await phone(ton);
    assert.equal(spent.left, 4);
    assert.equal(spent.newSlot, 1);
    assert.equal(spent.ends, now);
    const retried = await phone(ton);
    assert.deepEqual([retried.left, retried.newSlot], [4, undefined]);
    const second = await laptop(round);
    assert.deepEqual([second.left, second.newSlot], [3, 2]);
    assert.equal((await phone(startId('theme', 2))).left, 2);
    assert.equal((await laptop(startId('ton', dayNumber(clock)))).left, 1);
    const race = await Promise.all([phone(startId('extra', 5)), laptop(startId('ton', dayNumber(clock)))]);
    assert.deepEqual(race.map(r => r.accepted), [true, false]);
    assert.deepEqual(race.map(r => r.newSlot), [5, undefined]);
    assert.equal(shared.starts.starts.length, ACCOUNT);
    assert.equal(shared.starts.answers[ton], 'african-lion');
    assert.equal(shared.starts.answers[round], 'syrian-hamster');
    assert.deepEqual(await spend(ids[0], 'extra-7', dayNumber(now) - 1), { accepted: false, stale: true });
    shared.vip = { n: 17, until: null };
    const unlimited = await laptop(startId('ton', dayNumber(clock)));
    assert.deepEqual([unlimited.left, unlimited.newSlot], [null, undefined]);
    shared.vip.until = new Date(now);
    assert.equal((await phone(startId('extra', 7))).accepted, false);
    clock = dayStart(dayNumber(now) + 1);
    assert.equal((await laptop(startId('extra', 8))).left, 4);
    assert.equal((await phone(startId('ton', dayNumber(clock)))).left, 3);
    assert.equal((await phone(ton)).stale, true);
});

test('a paid-only sixth start cannot replace an unfinished free round or earn BP or XP', () => {
    const started = (n) => 'extra-' + n + '-' + 'c'.repeat(24);
    const starts = { day: 4, starts: [1, 2, 3, 4, 5, 6].map(started) };
    const round = (n) => ({ round: n, start: started(n), score: 500, grades: Array(7).fill('high') });
    const save = newRounds();
    assert.deepEqual(addRounds(save, [round(6)], 4, starts), { rounds: [], coins: 0, xp: 0 });
    const got = addRounds(save, [1, 2, 3, 4, 5, 6].map(round), 4, starts);
    assert.deepEqual(got, { rounds: [1, 2, 3, 4, 5], coins: EXTRA.coins * ACCOUNT, xp: EXTRA.xp * ACCOUNT });
});

test('configuration, signed raw bytes, timestamp, early sale 100 and regular sale 101', () => {
    for (const k of Object.keys(env)) assert.equal(vip.vipSettings({ ...env, [k]: undefined }), null);
    assert.equal(vip.vipSettings({ ...env, ABS_VIP_OFFERS: '{}' }), null);
    assert.equal(vip.vipSettings({ ...env, ABS_VIP_OFFERS: env.ABS_VIP_OFFERS.replace('https:', 'http:') }), null);
    const body = Buffer.from('{ "type": "event" }');
    const time = Math.floor(now / 1000);
    const sig = crypto.createHmac('sha256', settings.secret).update(time + '.').update(body).digest('hex');
    const header = 't=' + time + ',v1=' + sig;
    assert.equal(vip.readEvent(body, header, settings.secret, now).type, 'event');
    assert.equal(vip.readEvent(Buffer.from('{}'), header, settings.secret, now), null);
    assert.equal(vip.readEvent(body, header, settings.secret, now + 301000), null);
    const early = vip.offersAt(settings, 99);
    assert.deepEqual(early, vip.offersAt(settings, 0), 'the answer is the same, however many places are taken');
    assert.deepEqual(early.map(o => o.first), [undefined, 100, 100]);
    assert.deepEqual(early.map(o => o.later), [undefined, 'later', 'groupLater']);
    assert.ok(vip.offersAt(settings, 100).every(o => !('left' in o || 'first' in o || 'later' in o)));
    assert.deepEqual(vip.offersAt(settings, 100).map((o) => o.price), ['month', 'later', 'groupLater']);
    assert.equal(vip.checkout(settings, 100, player, 'forever', true), null);
    assert.equal(vip.checkout(settings, 1, player, 'unknown', true), null);
});

function sandbox() {
    const users = ids.map((_id) => ({ _id }));
    const sales = new Map();
    const counters = {};
    const db = {
        user: (id) => users.find((u) => u._id === id),
        email: (value) => value === 'lookup' && users[1],
        increment: key => (counters[key] = (counters[key] || 0) + 1),
        sale: (id) => sales.get(id),
        invite: (code) => [...sales.values()].find((sale) => sale.code === code),
        write: (sale) => sales.set(sale._id, sale),
        refresh(id) {
            const user = db.user(id);
            return user.vip = vip.membership([...sales.values()].filter((sale) => sale.owner === id || sale.taken.includes(id)), ids.indexOf(id) + 1);
        }
    };
    let committed = Promise.resolve();
    const run = fn => (committed = committed.then(() => fn(db)));
    const event = (type, payment, fields = {}) => vip.applyEvent({ type, created: now / 1000, data: { object: { payment_intent: payment, ...fields } } }, settings, run);
    const buy = (payment, link, id = ids[0]) => event('checkout.session.completed', payment, { id: payment, payment_link: link, payment_status: 'paid', client_reference_id: id, customer_details: { email: 'lookup' } });
    return { users, sales, event, buy, counters, run };
}

test('confirmed recipient beats checkout email for gifts and parents, missing reference uses email', async () => {
    const { users, buy, counters } = sandbox();
    for (const n of [2, 3]) {
        const url = vip.checkout(settings, 99, users[n], 'forever', true);
        const ref = new URL(url).searchParams.get('client_reference_id');
        assert.equal(ref, ids[n]);
        await buy('gift' + n, 'early', ref);
        assert.equal(users[n].vip.until, null);
        assert.equal(vip.checkout(settings, 101, users[n], 'month', false), null);
    }
    assert.equal(users[1].vip, undefined);
    await buy('email', 'later', null);
    assert.ok(vip.isVip(users[1]));
    await buy('email', 'later', null);
    assert.equal(counters.sales, 3);
    assert.equal(await buy('other', 'unrecognized'), null);
});

test('30 days stack, forever replaces them, a refund leaves independent purchases intact', async () => {
    const { users, buy, event } = sandbox();
    await buy('one', 'month');
    await buy('two', 'month');
    assert.equal(+users[0].vip.until, now + 60 * 86400000);
    await buy('three', 'early');
    assert.equal(users[0].vip.until, null);
    await event('charge.refunded', 'three', { refunded: true });
    assert.equal(+users[0].vip.until, now + 60 * 86400000);
    await event('charge.refunded', 'late', { refunded: true });
    await buy('late', 'groupLater');
    assert.equal(users[0].vip.plan, 'month');
});

test('three places, one webhook twice, lost and won disputes, refund of all four is final', async () => {
    const { users, sales, buy, counters, event, run } = sandbox();
    await buy('bundle', 'group');
    const { code } = sales.get('bundle');
    await buy('bundle', 'group');
    assert.equal(counters.paid_friends, 1);
    const take = (n) => vip.take(code, ids[n], run);
    assert.equal(await take(0), null);
    for (const n of [1, 2, 3]) assert.equal(await take(n), n + 1);
    assert.equal(await take(1), null);
    assert.equal(await take(4), null);
    const numbers = () => users.slice(0, 4).map((user) => user.vip?.n);
    const original = numbers();
    assert.equal(new Set(original).size, 4);
    await event('charge.dispute.closed', 'bundle', { status: 'lost' });
    assert.ok(numbers().every((n) => !n));
    await event('charge.dispute.closed', 'bundle', { status: 'won' });
    await event('charge.dispute.created', 'bundle');
    assert.deepEqual(numbers(), original);
    await event('charge.refunded', 'bundle', { refunded: true });
    await event('charge.dispute.closed', 'bundle', { status: 'won' });
    assert.ok(numbers().every((n) => !n));
});

test("the owner's gift is forever: payments and refunds leave it, nothing counts as a sale, and only a gift can be taken back", async () => {
    const { users, sales, buy, counters, event, run } = sandbox();
    const give = (n, on) => vip.give(ids[n], ids[5], on, run);
    assert.equal(await give(0), true);
    assert.ok(vip.forever(users[0]));
    assert.equal(users[0].vip.n, 1);
    assert.equal(sales.get('gift-' + ids[0]).by, ids[5]);
    assert.equal(await give(0), false, 'once is enough');
    assert.deepEqual(counters, {});
    assert.equal(vip.checkout(settings, 0, users[0], 'forever', true), null);
    // Somebody pays for the same account anyway and gets the money back: the gift is still there.
    await buy('late', 'month');
    await event('charge.refunded', 'late', { refunded: true });
    assert.ok(vip.forever(users[0]));
    // On top of a paid month, and back to exactly that month.
    await buy('month', 'month', ids[1]);
    const until = +users[1].vip.until;
    assert.equal(await give(1, false), false, 'a paid membership stays');
    assert.equal(await give(1), true);
    assert.equal(users[1].vip.until, null);
    assert.equal(await give(1, false), true);
    assert.equal(+users[1].vip.until, until);
    assert.equal(await give(0, false), true);
    assert.equal(users[0].vip, undefined);
    assert.equal(await give(0), true, 'and once more');
    assert.deepEqual(counters, { sales: 2, paid_month: 2 });
    const at = new Date(now), later = new Date(now + 86400000);
    assert.equal(vip.membership([{ _id: 'pi', plan: 'month', at }, { _id: 'gift-x', plan: 'forever', at: later }], 3).until, null);
});

test('only the owner gives VIP, to any account and their own too', async (t) => {
    const mine = { ...env, ABS_OWNER_USER_IDS: ids[0] };
    const before = Object.fromEntries(Object.keys(mine).map((key) => [key, process.env[key]]));
    Object.assign(process.env, mine);
    t.after(() => { for (const [key, value] of Object.entries(before)) if (value === undefined) delete process.env[key]; else process.env[key] = value; });
    const { runAction } = require('../lib/admin');
    const asked = [];
    t.mock.method(require('../lib/models/User'), 'findById', async () => ({ _id: ids[0], username: 'Somebody', vip: { n: 1, until: null, payment: 'gift-' + ids[0] } }));
    t.mock.method(vip, 'give', async (...args) => { asked.push(args); return args[2]; });
    const owner = { _id: ids[0], username: 'Owner', role: 'admin' };
    const { vip: sign, vipNumber, gift } = await runAction(owner, { op: 'vip', userId: ids[0] });
    assert.deepEqual([sign, vipNumber, gift], [true, 1, 'back']);
    for (const role of ['admin', 'moderator']) await assert.rejects(runAction({ _id: ids[1], username: 'Other', role }, { op: 'vip', userId: ids[0] }), { status: 403 });
    await assert.rejects(runAction(owner, { op: 'vip', userId: 'nobody' }), { status: 400 });
    await assert.rejects(runAction(owner, { op: 'vip', userId: ids[0], on: false }), { status: 409 });
    assert.deepEqual(asked, [[ids[0], ids[0], true], [ids[0], ids[0], false]]);
});

test('past games and shared extras stay practice, outside reward, streak, ranking and prize paths', () => {
    const src = fs.readFileSync('astro/src/scripts/extreme-diff.js', 'utf8');
    assert.match(src, /begin\(value, true, false, true\)/);
    assert.match(src, /if \(game.practice\) return;/);
    assert.match(src, /if \(game.sent \|\| game.themed \|\| game.past\) pay.hide/);
    assert.match(src, /league.over\(!game.practice\)/);
    for (const target of ['world', 'rivals']) assert.ok(src.includes(target + '.over(game.practice ? null'));
    assert.ok(src.includes("opponent?.screen(name === 'over' && !game.practice"));
    assert.doesNotMatch(fs.readFileSync('astro/src/scripts/vip.js', 'utf8'), /window.open|showModal|Math.random/);
    assert.doesNotMatch(fs.readFileSync('astro/src/scripts/past-days.js', 'utf8'), /claim|rewardApi|keepRound|saveKey/);
});

test('two early checkouts can finish together, and duplicate delivery counts once', async () => {
    const { users, buy, counters, sales } = sandbox();
    counters.sales = 99;
    const links = users.slice(0, 2).map(user => vip.checkout(settings, counters.sales, user, 'forever', true));
    const pay = n => buy('sale' + n, 'early', new URL(links[n]).searchParams.get('client_reference_id'));
    const results = await Promise.all([pay(0), pay(1), pay(0)]);
    assert.deepEqual(results, ['forever', 'forever', null]);
    assert.equal(counters.sales, 101);
    assert.deepEqual([...sales.values()].map(sale => sale.sequence), [100, 101]);
    assert.ok(users.slice(0, 2).every(user => vip.forever(user)));
    assert.equal(vip.checkout(settings, counters.sales, users[2], 'forever', true), null);
    assert.ok(vip.checkout(settings, counters.sales, users[2], 'forever', false));
});

test('a guest start follows sign-in once, with no awards for themes, changed picks or a later day', () => {
    const id = 'extra-12-' + 'a'.repeat(24);
    const guest = answer(null, null, id, now, false, false, 'owl');
    const saved = answer(player, null, id, now, true, false, guest.save.answers[id]);
    const retry = answer(player, saved.save, id, now, true, false, 'other');
    assert.equal(retry.left, ACCOUNT - 1);
    assert.equal(retry.save.answers[id], 'owl');
    const day = dayNumber(now);
    const round = { round: 12, start: id, score: 440, picks: ['owl'], grades: Array(7).fill('high') };
    const pay = (state, item, when = day) => addRounds(newRounds(), [item], when, state);
    assert.equal(pay(retry.save, round).coins, EXTRA.coins);
    for (const denied of [pay(undefined, round), pay(retry.save, round, day + 1),
        pay(retry.save, { ...round, picks: ['other'] }), pay({ day, starts: ['theme-12'] }, round)]) {
        assert.deepEqual(denied, { coins: 0, xp: 0, rounds: [] });
    }
});

test('a group has exactly one remaining place when two accounts try to take it', async () => {
    const { buy, sales, run } = sandbox();
    await buy('bundle', 'group');
    const { code } = sales.get('bundle');
    const take = i => vip.take(code, ids[i], run);
    await take(1);
    await take(2);
    const results = await Promise.all([take(3), take(4)]);
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal(sales.get('bundle').taken.length, 3);
});

test('trial link uses the local day, shop price, visible impressions and per-account dismissal', async () => {
    const { say, tongue } = require('../astro/src/lib/tongue.mjs');
    const { DAY } = require('../lib/game-day.mjs');
    const source = ['forever-price', 'trial-end'].map(name => fs.readFileSync('astro/src/scripts/' + name + '.js', 'utf8')).join('\n')
        .replace(/^import .+$/gm, '').replaceAll('export function', 'function');
    const events = [], storage = new Map();
    let seen, line, tapped, dismissed = 0, requests = 0;
    const show = require('node:vm').runInNewContext(source + '\nshowTrial', {
        ACCOUNT, TRIAL_DAYS, dayStart, calendarDay: dayNumber, say, tongue, performance: { now: () => 0 },
        document: { createElement: () => ({
            style: {}, dataset: {}, append(text, link) { Object.assign(this, { text, link }); },
            addEventListener(name, fn) { tapped = fn; }, remove() { line = null; }
        }) },
        window: { addEventListener() {}, removeEventListener() {} },
        localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
        IntersectionObserver: class { constructor(fn) { seen = fn; } observe() {} disconnect() {} },
        setTimeout(fn, ms) { if (!ms) fn(); }, clearTimeout() {},
        measure: name => events.push(name),
        authApi: async action => {
            assert.equal(action, 'vip');
            return { ok: ++requests === 1, body: { data: { offers: [{ plan: 'month', price: 'other' }, { plan: 'forever', price: 'test price' }] } } };
        }
    });
    const ends = +new Date(2027, 0, 5, 20, 24);
    const back = '/one-ton#more';
    const draw = (id, now, left = null) => show({ after(node) { line = node; } }, id, { ends, now, left }, 0, back, () => { dismissed++; }, assert.fail);
    const close = draw('a', ends - 23 * 3600000);
    assert.equal(line.text, 'Last day without a limit. From tomorrow the daily round and 5 extra rounds a day stay free. ');
    assert.equal(line.link.href, '/vip?plan=forever&back=' + encodeURIComponent(back));
    seen([{ isIntersecting: false }]);
    assert.deepEqual(events, []);
    seen([{ isIntersecting: true }]);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(line.link.textContent, 'No limit forever for test price');
    close();
    const later = draw('a', ends - 3600000);
    assert.equal(line.text.replace(/\s/g, ' '), 'Last day without a limit. From 8:24 PM the daily round and 5 extra rounds a day stay free. ');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(line.link.textContent, 'No limit forever for test price');
    tapped();
    later();
    draw('a', ends, ACCOUNT);
    assert.equal(line, null);
    assert.equal(dismissed, 2);
    assert.equal(requests, 1);
    assert.deepEqual(events, ['trial_seen', 'trial_tap']);
    draw('b', ends, 4);
    assert.equal(line.text, 'Your 3 days are over. The daily round and 5 extra rounds a day stay free. 4 left today. ');
});

// Exercise the actual result controls without starting a browser.
test('the daily button stays free, the limit replaces the extra button and returns to the requested set', async () => {
    const { runInNewContext } = require('node:vm');
    const { say } = require('../astro/src/lib/tongue.mjs');
    const source = fs.readFileSync('astro/src/scripts/extra-rounds.js', 'utf8')
        .replace("import('./join-form.js')", 'loadForm()')
        .replace("import('./round-wall.js')", 'loadDoors()')
        .replace(/^import .+$/gm, '').replace('export function', 'function').replaceAll('import.meta.env.PUBLIC_ABS_VIP', 'flag');
    const back = '/extreme-diff#continue-17-siege';
    const today = dayNumber(Date.now());
    async function mount(flag, user, wentWell = false, hold, language = 'en') {
        let starts;
        const events = [];
        const loads = [];
        const nodes = {};
        const get = selector => nodes[selector] ||= {
            prepend(node) { node.parentElement = this; this.child = node; },
            remove() { this.parentElement.child = null; },
            after(node) { node.parentElement = this.parentElement; },
            append(node) { node.parentElement = this; },
            contains(node) { return node.parentElement === this; },
            hasAttribute: () => false,
            before(node) { node.parentElement = this.parentElement; }
        };
        get('[data-remind]').nextElementSibling = get('home');
        get('[data-again]').parentElement = get('actions');
        const root = { dataset: {}, querySelector: get };
        const context = {
            flag, say, tongue: () => language, allowance, answer, dayNumber, dayStart, TRIAL_DAYS, performance,
            count: String, guestLevel: () => ({ coins: 305, xp: 111 }),
            async loadDoors() {
                return { async showDoors(here, card) {
                    if (!here.guest) return;
                    const { openLimit } = await context.loadForm();
                    if (!here.closed) openLimit(card, here, 'Play now');
                } };
            },
            async loadForm() {
                loads.push('form');
                await hold;
                return { openLimit(card, wall, label) {
                    loads.push([card === get('[data-limit]'), wall.back, label]);
                    wall.panel = get('form');
                    get('[data-limit-guest]').prepend(wall.panel);
                } };
            },
            scoreVisitor: Promise.resolve(user), document: { addEventListener() {} },
            keptRounds: () => ({ starts }), keepStarts: value => { starts = value; },
            measure: event => events.push(event)
        };
        const setup = runInNewContext(source + '\nextraRounds', context);
        const card = setup(root, today, () => {}, () => {}, () => wentWell);
        await Promise.resolve();
        return { get, card, events, loads };
    }
    for (const flag of ['on', 'off']) {
        const { get, card, events, loads } = await mount(flag, null);
        assert.equal(card.draw(false, back), '1 left today');
        assert.equal(card.blocked(), false);
        await card.start('theme-17', 'owl');
        assert.equal(card.blocked(), true);
        assert.deepEqual(loads, []);
        card.draw(false, back);
        card.draw(false, back);
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(loads, ['form', [true, back, flag === 'on' ? 'Play now' : 'Keep going']]);
        assert.equal(card.atDoors(), flag === 'on');
        assert.equal(get('[data-limit-points]').textContent, 'Your 305 BattlePoints and 111 XP come with you.');
        assert.equal(get('[data-limit-points]').hidden, false);
        assert.equal(get('[data-limit-guest]').child, get('form'));
        assert.equal(get('[data-again]').hidden, true);
        assert.equal(get('[data-limit]').contains(get('[data-remind]')), true);
        assert.equal(get('[data-continue]').href, '/signup?returnTo=' + encodeURIComponent(back));
        assert.deepEqual(events, ['guest_limit']);
        assert.equal(get('[data-limit-title]').textContent, "Don’t stop now.");
        card.draw(true, back);
        assert.equal(get('[data-again]').hidden, false);
        assert.equal(get('[data-limit]').hidden, true);
        assert.equal(get('[data-limit-guest]').child, null);
        const hold = Promise.withResolvers();
        const late = await mount(flag, null, false, hold.promise);
        await late.card.start('theme-17', 'owl');
        late.card.draw(false, back, true);
        late.card.draw(true, back);
        hold.resolve();
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(late.loads, ['form']);
        assert.ok(!late.get('[data-limit-guest]').child, 'a late form cannot reopen the wall');
        const member = await mount(flag, { allowance: { left: 0 } }, true);
        assert.equal(member.card.draw(false, back), '');
        assert.deepEqual(member.loads, []);
        assert.equal(member.get('[data-limit]').hidden, flag === 'off');
        assert.equal(member.get('[data-continue]').href, flag === 'on' ? '/vip?back=' + encodeURIComponent(back) : undefined);
        const japanese = await mount(flag, { allowance: { left: 0 } }, false, null, 'ja');
        japanese.card.draw(false, back);
        assert.equal(japanese.get('[data-continue]').href, flag === 'on' ? '/ja/vip?back=' + encodeURIComponent(back) : undefined);
        assert.equal(japanese.card.back(), flag === 'on' ? back : undefined);
        japanese.card.draw(true, back);
        assert.ok(!japanese.card.back());
        assert.equal(member.card.atDoors(), flag === 'on');
        assert.equal(member.get('[data-limit-guest]').hidden, flag === 'on' ? true : undefined);
        const recent = await mount(flag, { allowance: { left: 0, ends: now, now } });
        recent.card.draw(false, back);
        assert.equal(recent.card.atDoors(), flag === 'on');
        member.card.draw(true, back);
        assert.equal(member.card.atDoors(), false);
        const trial = await mount(flag, { allowance: { left: null, days: TRIAL_DAYS } });
        assert.equal(trial.card.draw(false, back), flag === 'on' ? 'No limit for 2 more days' : '');
    }
});
