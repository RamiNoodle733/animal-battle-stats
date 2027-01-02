'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');
process.env.JWT_SECRET ||= require('node:crypto').randomUUID();
const db = require.resolve('../lib/mongodb');
require.cache[db] = { id: db, filename: db, loaded: true, exports: { connectToDatabase: async () => {} } };
const handler = require('../api/auth');
const { signToken } = require('../lib/auth');
const { rowKey } = require('../lib/extreme-record.mjs');
const { dayNumber, DAY, FIRST_DAY } = require('../lib/game-day.mjs');
const { withClock, accountDay } = require('../server/player-clock');
const vip = require('../lib/vip');
const User = require('../lib/models/User');
const Round = require('../lib/models/ExtremeRound');

const id = new Types.ObjectId();
const other = new Types.ObjectId();
const session = (u, expiresIn = 600) => signToken({ userId: String(u), username: 'Player' }, { expiresIn });
const token = session(id);
const daily = { d: 5, r: null, p: ['lion', 'tiger', 'orca', 'elk', 'cheetah', 'leopard', null],
    o: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], g: 'ehmldxa', h: [2, 25, 50, 80, 0, 3, 100], s: 243 };
const extra = { ...daily, r: 3, animal: 'wolf' };
const stored = (row, slot = 0, u = id) => ({ ...row, u, slot, at: new Date(500), _id: u + ':' + rowKey(row), x: 1 });

async function request(query = {}, body, auth = token, method = body ? 'POST' : 'GET') {
    const headers = { 'content-type': 'application/json', ...(typeof auth === 'string' ? { authorization: 'Bearer ' + auth } : auth) };
    const res = {
        headers: {}, setHeader(name, value) { this.headers[name] = value; },
        getHeader(name) { return this.headers[name]; },
        status(status) { this.code = status; return this; },
        json(value) { this.body = value; }
    };
    const req = { query: { action: 'extreme-review', ...query }, method, body, headers };
    await withClock(headers, async () => {
        await accountDay(req, 'auth.js');
        await handler(req, res);
    });
    assert.equal(res.headers['Cache-Control'], 'private, no-store');
    assert.equal(res.body.success, res.code === 200);
    if (res.code !== 200) assert.equal(res.body.data, undefined);
    return { status: res.code, data: res.body.data, ready: res.body.ready, claimed: res.body.claimed };
}
const post = key => request({}, { key });

// Replace only the database boundary. Exercise the route, JWT, projection, casting and atomic update filter.
function fixture(t) {
    const user = { _id: id, createdAt: new Date(Date.now() - 20 * DAY) };
    const rows = [stored(daily), stored(extra, 1), stored({ ...daily, d: 8 }, 0, other)];
    const state = { user, rows, writes: 0, reads: 0, enabled: true };
    t.mock.method(vip, 'vipSettings', () => state.enabled ? {} : null);
    t.mock.method(User.collection, 'findOne', async (filter, opts) => {
        assert.equal(opts.projection.extremeReviewKey, 1);
        assert.equal(filter.movedTo, null);
        return filter._id.equals(id) && !user.movedTo ? { ...user } : null;
    });
    t.mock.method(User.collection, 'updateOne', async (filter, change) => {
        state.beforeWrite?.();
        assert.deepEqual(change, { $set: { extremeReviewKey: change.$set.extremeReviewKey } });
        assert.equal(filter.extremeReviewKey, null);
        assert.ok(filter._id.equals(id));
        if (user.extremeReviewKey || user.movedTo || filter['vip.n'] !== (user.vip?.n ?? null)
            || Number(filter['vip.until']) !== Number(user.vip?.until ?? null)
            || Number(filter.passwordChangedAt) !== Number(user.passwordChangedAt ?? null))
            return { matchedCount: 0 };
        user.extremeReviewKey = change.$set.extremeReviewKey;
        state.writes++;
        return { matchedCount: 1 };
    });
    t.mock.method(Round.collection, 'findOne', async filter => {
        state.reads++;
        assert.ok(filter.u.equals(id));
        return rows.find(r => r.u.equals(filter.u) && r._id === filter._id);
    });
    t.mock.method(Round.collection, 'find', (filter, opts) => {
        state.reads++;
        assert.ok(filter.u.equals(id));
        assert.deepEqual(opts.sort, { d: -1, at: -1, slot: -1 });
        assert.equal(opts.limit, 41);
        const older = r => !filter.$or || filter.$or.some(part => Object.entries(part).every(([k, value]) =>
            value?.$lt !== undefined ? r[k] < value.$lt : +r[k] === +value));
        return { toArray: async () => rows.filter(r => r.u.equals(filter.u) && older(r))
            .sort((a,b) => b.d - a.d || b.at - a.at || b.slot - a.slot).slice(0, opts.limit) };
    });
    return state;
}

test('private even on failure, disabled, wrong method, missing, expired, invalidated and foreign sessions', async t => {
    const state = fixture(t);
    state.enabled = false;
    assert.equal((await request()).status, 400);
    assert.equal((await post('D5')).status, 400);
    state.enabled = true;
    for (const auth of [null, 'bad', session(other), session(id, -20)])
        assert.equal((await request({}, undefined, auth)).status, 401);
    assert.equal((await request({}, { key: 'D5' }, null)).status, 401);
    assert.equal((await request({}, { key: 'D5' }, { authorization: 'Bearer ' + token, 'content-type': 'text/plain' })).status, 415);
    assert.equal((await request({}, { key: 'D5' }, { cookie: 'abs_auth_token=' + token, origin: 'https://invalid.example' })).status, 403);
    assert.equal((await request({}, undefined, token, 'PUT')).status, 405);
    state.user.passwordChangedAt = new Date(Date.now() + DAY);
    assert.equal((await request()).status, 401);
    delete state.user.passwordChangedAt;
    state.user.movedTo = other;
    assert.equal((await post('D5')).status, 401);
    assert.equal(state.reads + state.writes, 0);
});

test('no client rows, noncanonical keys, forged ownership, incomplete rounds or unsaved claims', async t => {
    const state = fixture(t);
    for (const key of ['D01', 'D-1', 'D5\n', 'E5-100000', 'E5--0', 'D9007199254740992', id + ':D5', { $ne: null }, ['D5'], '']) {
        assert.equal((await request({ key })).status, 400);
        assert.equal((await post(key)).status, 400);
    }
    for (const q of [{ userId: String(other) }, { key: 'D5', cursor: '5.500.0' }, { cursor: '1.100.301' }, { cursor: ['5.500.0'] }])
        assert.equal((await request(q)).status, 400);
    assert.equal((await request({}, { key: 'D5', ...daily })).status, 400);
    assert.equal((await request({ key: 'D5' }, {})).status, 400);
    for (const [index, bad] of [{ p: [] }, { o: [] }, { h: [0] }, { g: 'aaaaaaa' }, { s: 701 }, { g: 'eeeeeee' }].entries()) {
        const d = 20 + index;
        state.rows.push(stored({ ...daily, d, ...bad }));
        assert.equal((await post('D' + d)).status, 404);
    }
    for (const key of ['D8', 'D99']) assert.equal((await post(key)).status, 404);
    assert.equal(state.writes, 0);
});

test('closing during the check leaves the choice open, rejects mismatches and releases no saved rows', async t => {
    const state = fixture(t);
    const check = (key, picks) => request({}, { key, check: picks });
    assert.equal((await check('D5', [])).status, 400);
    assert.equal((await check('D5', daily.p.with(0, 'elk'))).status, 400);
    assert.equal((await check('D8', daily.p)).status, 404);
    assert.deepEqual(await check('D5', daily.p), { status: 200, data: undefined, ready: true, claimed: undefined });
    assert.equal((await request()).data.freeKey, null);
    assert.equal(state.writes, 0);
    assert.equal((await check('E5-3', extra.p)).ready, true);
    assert.equal((await post('E5-3')).claimed, true);
    assert.equal((await check('D5', daily.p)).status, 409);
    assert.equal(state.user.extremeReviewKey, 'E5-3');
});

test('the dialog waits for a paint before spending a guest or account review, including slow and duplicate opens', async t => {
    const state = fixture(t);
    const source = require('node:fs').readFileSync('astro/src/scripts/review-panel.js', 'utf8')
        .replace(/^import .+$/gm, '').replaceAll('export function', 'function');
    const frames = [], events = [], storage = new Map();
    const window = {};
    let panel, delay, resume;
    const document = { createElement: dialog, body: { append() {} },
        addEventListener(event, fn) { assert.equal(event, 'visibilitychange'); resume = fn; } };
    function dialog() {
        const nodes = new Map();
        const part = key => {
            if (key === '[data-switch-picks]') return null;
            if (!nodes.has(key)) nodes.set(key, { querySelector: part, querySelectorAll: () => [], getClientRects: () => [{}],
                closest: () => panel, addEventListener() {} });
            return nodes.get(key);
        };
        return panel = { isConnected: true, querySelector: part, setAttribute() {}, addEventListener() {},
            hasAttribute() { return this.open; }, showModal() { this.open = true; }, close() { this.open = false; this.isConnected = false; } };
    }
    const openReview = require('node:vm').runInNewContext(source + '\nopenReview', {
        document, window, rowKey, say: String, tongue: () => 'en', esc: String, whenSeen: () => () => {},
        visitor: Promise.resolve(null), pendingKeys: () => new Set(), matchMedia: () => ({ matches: true }),
        requestAnimationFrame: fn => frames.push(fn), NEVER_OURS: [], reviewFocus: require('../astro/src/lib/fight-review.mjs').reviewFocus,
        honours: () => [], reason: () => '',
        localStorage: { getItem: key => storage.get(key), setItem: (k, v) => storage.set(k, v) },
        measure: event => events.push(event),
        async authApi(action, options) {
            const reply = options ? await request({}, options.body) : await request({ key: 'D5' });
            if (options?.body.check) await delay;
            return { ok: reply.status === 200, status: reply.status, body: reply };
        }
    });
    const fights = daily.p.map((pick, i) => ({ pick, foe: daily.o[i], points: 10, bestPoints: 20, options: [] }));
    const click = async (verified = false, swap = null) => {
        openReview({ row: daily, verified, animals: new Map(), reviewer: { inspect: () => fights, exchange: () => swap } });
        await new Promise(resolve => setImmediate(resolve));
        return panel.querySelector('.rv-body').innerHTML;
    };
    for (const signed of [false, true]) {
        window.ABS_USER = signed ? { id } : null;
        events.length = 0;
        if (signed) {
            const saving = state.rows.shift();
            assert.match(await click(), /still saving[\s\S]*data-retry/);
            assert.equal(frames.length, 0);
            state.rows.unshift(saving);
            await panel.querySelector('[data-retry]').onclick();
            assert.match(panel.querySelector('.rv-body').innerHTML, /rv-lines/);
            panel.close();
            while (frames.length) await frames.shift()();
            assert.equal(state.writes, 0);
            const hold = Promise.withResolvers();
            delay = hold.promise;
            const checking = click();
            await new Promise(resolve => setImmediate(resolve));
            panel.close();
            hold.resolve();
            await checking;
            assert.equal(frames.length, 0);
            assert.equal(state.writes, 0);
        }
        const html = await click();
        assert.doesNotMatch(html, /data-free|Use my free review/);
        assert.match(html, /rv-lines[\s\S]*That was your free review\.[\s\S]*data-get[\s\S]*rv-links/);
        assert.equal(panel.querySelector('[data-get]').href, '/vip?back=career');
        panel.close();
        while (frames.length) await frames.shift()();
        assert.equal(state.writes, 0);
        assert.equal(storage.size, signed ? 1 : 0);
        await click();
        await frames.shift()();
        document.hidden = true;
        await frames.shift()();
        assert.equal(state.writes, 0);
        assert.equal(storage.size, signed ? 1 : 0);
        panel.close();
        document.hidden = false;
        resume();
        await click();
        await click();
        assert.equal(frames.length, 2);
        assert.equal(state.writes, 0);
        while (frames.length) await frames.shift()();
        assert.equal(events.filter(name => name === 'review_free').length, 1);
        assert.equal(signed ? state.user.extremeReviewKey : storage.get('abs-review-free'), 'D5');
        assert.match(await click(), /rv-lines[\s\S]*data-get/);
        assert.equal(frames.length, 0);
    }
    state.user.vip = { n: 7 };
    assert.doesNotMatch(await click(true, { gain: 19 }), /data-switch-picks/);
    assert.match(await click(true, { gain: 20 }), /Your worst pick[\s\S]*data-switch-picks[\s\S]*rv-lines/);
    for (const verified of [false, true]) {
        const html = await click(verified);
        assert.match(html, /rv-lines/);
        assert.doesNotMatch(html, /data-get|free review/);
    }
});

test('only deliberate POST unlocks one saved row, with retries, no private fields or other games', async t => {
    const state = fixture(t);
    const locked = { access: 'free', freeKey: null, rows: [], next: null };
    assert.deepEqual((await request()).data, locked);
    assert.deepEqual((await request({ key: 'D5' })).data, locked);
    assert.equal(state.reads, 0);
    const own = { ...locked, freeKey: 'E5-3', rows: [extra] };
    const replies = await Promise.all([post('E5-3'), post('E5-3')]);
    for (const reply of replies) assert.deepEqual(reply.data, own);
    assert.equal(replies.filter(r => r.claimed).length, 1);
    assert.equal((await post('E5-3')).claimed, undefined);
    assert.deepEqual((await request()).data, own);
    assert.deepEqual((await request({ key: 'E5-3' })).data, own);
    assert.deepEqual((await request({ key: 'D5' })).data, { ...own, rows: [] });
    assert.equal((await post('D5')).status, 409);
    assert.deepEqual((await post('E5-3')).data, own);
    assert.equal(state.writes, 1);
});

test('racing different reviews have only one winner, even with simultaneous reads', async t => {
    const state = fixture(t);
    const replies = await Promise.all([post('E5-3'), post('D5')]);
    assert.deepEqual(replies.map(r => r.status).sort(), [200, 409]);
    assert.equal(state.writes, 1);
    assert.deepEqual((await request()).data, replies.find(r => r.status === 200).data);
});

test('upgrade between read and claim does not spend the review', async t => {
    const state = fixture(t);
    state.beforeWrite = () => { state.user.vip = { n: 1 }; };
    assert.deepEqual((await post('D5')).data, { access: 'vip', freeKey: null, rows: [daily], next: null });
    assert.equal(state.writes, 0);
});

test('clocked reviews stay read-only and a saved game day prevents a second trial on an earlier clock', async t => {
    const { user } = fixture(t);
    const now = Date.UTC(2027, 0, 8, 2);
    t.mock.method(Date, 'now', () => now);
    const headers = { authorization: 'Bearer ' + session(id), 'x-clock': '360' };
    user.createdAt = new Date(now - 3 * DAY);
    user.signupDay = dayNumber(now) - 3;
    user.economy = { today: { day: FIRST_DAY + dayNumber(now) } };
    t.mock.method(User, 'findOneAndUpdate', () => assert.fail('no account clock write'));
    assert.deepEqual((await request({}, undefined, headers)).data, { access: 'free', freeKey: null, rows: [], next: null });
    delete user.economy;
    user.starts = { day: dayNumber(now) };
    assert.equal((await request({}, undefined, headers)).data.access, 'free');
});

test('paid and trial access, private practice, expiry and a permanent choice after an upgrade', async t => {
    const { user, rows } = fixture(t);
    const practice = { ...daily, r: -11 };
    rows.push(stored(practice, 2));
    user.createdAt = new Date();
    user.signupDay = dayNumber();
    assert.deepEqual((await request()).data, { access: 'trial', freeKey: null, rows: [practice, extra, daily], next: null });
    assert.deepEqual((await post('E5--11')).data.rows, [practice]);
    assert.equal(user.extremeReviewKey, undefined);
    user.gameDay = dayNumber();
    user.signupDay -= 3;
    user.createdAt = new Date(Date.now() - 3 * DAY);
    assert.equal((await request()).data.access, 'free');
    user.vip = { n: 12, until: new Date(Date.now() + DAY) };
    assert.deepEqual((await post('D5')).data, { access: 'vip', freeKey: null, rows: [daily], next: null });
    assert.deepEqual((await request({ key: 'D8' })).data.rows, []);
    assert.deepEqual((await request({ key: 'E5--11' })).data.rows, [practice]);
    user.vip.until = new Date(0);
    assert.deepEqual((await request()).data, { access: 'free', freeKey: null, rows: [], next: null });
    const saved = (await post('D5')).data;
    assert.deepEqual(saved, { access: 'free', freeKey: 'D5', rows: [daily], next: null });
    user.vip = { n: 12, until: null };
    assert.deepEqual((await post('E5-3')).data, { access: 'vip', freeKey: 'D5', rows: [extra], next: null });
    delete user.vip;
    assert.deepEqual((await request()).data, saved);
});

test('bounded descending pages with ties survive new rows, and a cursor cannot extend expired access', async t => {
    const { user, rows } = fixture(t);
    user.vip = { n: 7 };
    for (let r = 4; r <= 85; r++) rows.push(stored({ ...extra, r }, r));
    rows.push({ ...stored({ ...daily, d: 6 }), at: new Date(100) });
    const first = (await request()).data;
    assert.equal(first.rows.length, 40);
    assert.equal(first.rows[0].d, 6);
    assert.ok(first.next && !first.next.includes(String(id)));
    rows.push(stored({ ...daily, d: 7 }));
    const second = (await request({ cursor: first.next })).data;
    const last = (await request({ cursor: second.next })).data;
    assert.equal(last.next, null);
    const keys = [...first.rows, ...second.rows, ...last.rows].map(rowKey);
    assert.deepEqual(keys, ['D6', ...Array.from({ length: 83 }, (_, i) => 'E5-' + (85 - i)), 'D5']);
    delete user.vip;
    assert.deepEqual((await request({ cursor: first.next })).data, { access: 'free', freeKey: null, rows: [], next: null });
});
