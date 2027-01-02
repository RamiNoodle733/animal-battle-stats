'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/rare-board-test';

const board = require('../lib/rare-board');
const User = require('../lib/models/User');
const Finish = require('../lib/models/RareFinish');
const { dayStart, dayNumber, setClock } = require('../lib/game-day.mjs');
const { checkRares } = require('../lib/rare');
const { questionsOn } = require('../astro/src/lib/rare-day.mjs');
const { signToken } = require('../lib/auth');

test('the player’s midnight, including the last millisecond of grace, and the separate Japanese and Arabic daily games', async t => {
    setClock(() => ({ offset: -540 }));
    t.after(() => setClock(() => null));
    const day = 26, start = dayStart(day);
    assert.equal(new Date(start).getUTCHours(), 15);
    assert.equal(board.eligible(day, 'ja', start - 1), false);
    assert.equal(board.eligible(day, 'ja', start), true);
    assert.equal(board.eligible(day, 'ar', start), true);
    assert.equal(board.eligible(day - 1, 'ja', start + 1800000), true);
    assert.equal(board.eligible(day - 1, 'ja', start + 1800001), false);
    for (const tongue of [undefined, 'en', 'de', ['ja']]) assert.equal(board.eligible(day, tongue, start), false);
    for (const role of ['admin', 'moderator']) assert.equal(await board.finish({ role }, { day, tongue: 'ja', points: 500 }, start), null);
});

test('ten in distance and finish order, moderated names, and cached shared rows with personal places', async t => {
    const day = 29, tongue = 'ja', now = dayStart(day);
    const users = Array.from({ length: 12 }, (_, i) => ({ _id: new mongoose.Types.ObjectId(), username: 'Player' + i, requiresUsernameChange: i === 1 }));
    t.mock.method(require('../lib/vip'), 'sign', user => users.indexOf(user) < 2 ? { vip: true, vipNumber: 42 } : {});
    const rows = users.map(({ _id: userId }, i) => ({
        _id: `${day}:ja:${userId}`, userId, day, tongue, points: 555 - Math.floor(i / 2), at: new Date(now + i * 1000)
    }));
    t.mock.method(Finish, 'findById', id => ({ lean: () => rows.find(r => r._id === id) || null }));
    const top = t.mock.method(Finish, 'find', filter => {
        assert.deepEqual(filter, { day, tongue });
        return { sort(order) {
            assert.deepEqual(order, { points: -1, at: 1 });
            return { limit(n) { assert.equal(n, 10); return { lean: () => rows.slice(0, n) }; } };
        } };
    });
    t.mock.method(User, 'find', filter => {
        assert.deepEqual(filter._id.$in, users.slice(0, 10).map(u => u._id));
        return { select: fields => { assert.match(fields, /\bvip\b/); return { lean: () => users.slice(0, 10) }; } };
    });
    const count = t.mock.method(Finish, 'countDocuments', ({ $or }) => {
        if (!$or) return rows.length;
        return rows.filter(r => r.points > $or[0].points.$gt || (r.points === $or[1].points && r.at < $or[1].at.$lt)).length;
    });
    for (const [i, user] of users.entries()) {
        const result = await board.read(user._id, day, tongue, now);
        assert.deepEqual([result.day, result.place, result.of, result.top.length], [day, i + 1, 12, 10]);
        assert.deepEqual(result.top[1], { name: null, points: 555, mine: i === 1 });
        assert.equal(result.top.findIndex(row => row.mine), i < 10 ? i : -1);
        assert.equal(result.top[0].name, users[0].username);
        assert.equal(result.top[0].vipNumber, 42);
        assert.equal(result.top[2].vipNumber, undefined);
    }
    assert.equal(await board.read(new mongoose.Types.ObjectId(), day, tongue, now), null);
    assert.equal(top.mock.callCount(), 1);
    assert.equal(count.mock.callCount(), users.length + 1);
    const later = Date.now() + 20001;
    t.mock.method(Date, 'now', () => later);
    await board.read(users[0]._id, day, tongue, now);
    assert.equal(top.mock.callCount(), 2);
    assert.equal(count.mock.callCount(), users.length + 3);
});

test('GET refuses a guest before connecting and only reads a signed-in player’s own row', async t => {
    const db = t.mock.method(require('../lib/mongodb'), 'connectToDatabase', async () => {});
    const handler = require('../api/auth');
    const userId = String(new mongoose.Types.ObjectId());
    const day = dayNumber();
    const read = t.mock.method(board, 'read', async id => { assert.equal(id, userId); return { day, place: 1, of: 1, top: [] }; });
    async function call(signed, extra = {}, method = 'GET') {
        const headers = signed ? { authorization: 'Bearer ' + signToken({ userId, username: 'Runner' }) } : {};
        const res = { setHeader() {}, getHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
        await handler({ method, query: { action: 'rare-board', day: String(day), tongue: 'ja', ...extra }, headers }, res);
        return res;
    }
    assert.equal((await call(false)).code, 401);
    assert.equal((await call(true, { tongue: 'en' })).code, 400);
    assert.equal((await call(true, { day: String(day + 1) })).code, 400);
    assert.equal((await call(true, {}, 'POST')).code, 405);
    assert.equal(db.mock.callCount(), 0);
    const ok = await call(true, { userId: 'somebody-else' });
    assert.equal(ok.code, 200);
    assert.equal(ok.body.data.place, 1);
    assert.equal(read.mock.callCount(), 1);
});

test('a failed board write or read cannot undo a paid game or pay it twice', async t => {
    const { plan } = require('../data/rare/abroad/ja/game.json');
    const ladders = require('../data/rare/abroad/ja/ladders.json');
    const day = plan.first, now = dayStart(day) + 3600000;
    const used = new Set();
    const typed = questionsOn(day, plan).map(id => {
        const [name] = ladders[id].find(([one]) => !used.has(one));
        used.add(name);
        return name;
    });
    const games = checkRares([{ day, tongue: 'ja', typed, points: 9999 }], now);
    assert.ok(games[0].points <= 700);
    const { claimRare, claimGames } = require('../lib/rewards');
    let user, committed, failWrite;
    t.mock.method(mongoose, 'startSession', async () => ({
        async withTransaction(work) { await work(); committed = true; }, endSession() {}
    }));
    t.mock.method(User, 'findById', () => ({ session: () => user }));
    t.mock.method(User.prototype, 'save', async () => {});
    t.mock.method(User, 'aggregate', () => ({ option: async () => {} }));
    t.mock.method(require('../lib/models/SaveBackup'), 'updateOne', async () => {});
    t.mock.method(require('../lib/models/RewardClaim'), 'create', async () => {});
    t.mock.method(require('../lib/game-rounds'), 'saveDays', async () => {});
    const writes = [];
    t.mock.method(Finish, 'findOneAndUpdate', (filter, { $setOnInsert }) => {
        writes.push([committed, $setOnInsert.points, filter._id]);
        if (failWrite) throw new Error('offline');
        return { lean: () => ({ value: { ...filter, ...$setOnInsert }, lastErrorObject: { upserted: filter._id } }) };
    });
    t.mock.method(Finish, 'countDocuments', async () => { throw new Error('offline'); });
    t.mock.method(Finish, 'find', () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) }));
    for (const broken of [true, false]) {
        user = new User({ username: 'Runner', level: 95, xp: 0 });
        committed = false;
        failWrite = broken;
        const result = broken ? await claimRare(user._id, games, now) : await claimGames(user._id, { rare: games }, now);
        assert.equal(result.awarded, true);
        assert.equal('board' in result, false);
        assert.equal(result.economy.rare.game.points, games[0].points);
        assert.deepEqual(writes.pop(), [true, games[0].points, `${day}:ja:${user._id}`]);
        const again = await claimRare(user._id, games, now);
        assert.equal(again.xp, 0);
        assert.equal(writes.length, 0);
    }
});

test('the plate and records share one reply, even when a payment has no board', async () => {
    const code = require('node:fs').readFileSync('astro/src/scripts/ja-board.js', 'utf8')
        .replace(/^import .*$/gm, '').replace(/^export /gm, '');
    const { countedAs } = require('../astro/src/lib/counted.mjs');
    for (const name of ['ja_me_open', 'ja_rank_open']) assert.equal(countedAs(name), '');
    const game = { day: 14, tongue: 'ja' };
    const rank = { day: 14, place: 12, of: 128, top: [] };
    const labels = require('../data/rare/abroad/road/ja.json');
    const root = { dataset: { rankDay: '14' } };
    const fields = { span: {}, strong: {}, small: {} };
    const plate = {
        closest: () => root, addEventListener() {}, querySelector: name => fields[name],
        // (the page writes the gap as a star, RareSpawn.astro)
        dataset: Object.fromEntries([['placeLabel', 'Place {n}'], ['of', 'Out of {n}'], ['few', 'So far, place {n}'], ['title', 'Today’s ranking'], ['guest', 'Put my name on today’s ranking']].map(([name, key]) => [name, labels[key].replace('{n}', '*')]))
    };
    const window = {}, calls = [], events = {};
    const client = require('node:vm').runInNewContext(code + '\nwatchRanking(); todayBoard;', {
        window, dayNumber: () => 14, measure() {},
        document: { querySelector: () => plate, addEventListener: (name, cb) => { events[name] = cb; } },
        MutationObserver: class { observe() {} },
        authApi: async action => { calls.push(action); return { ok: true, body: { data: rank } }; }
    });
    assert.ok(plate.hidden);
    assert.equal(client(), null);
    window.ABS_AUTH = 'guest';
    await events['abs:guest']();
    assert.ok(!plate.hidden && !plate.disabled);
    assert.equal(fields.span.textContent, '今日のランキングに名前を載せる');
    assert.deepEqual(calls, []);
    window.ABS_AUTH = 'user';
    window.ABS_USER = { economy: { rare: {} } };
    await events['abs:user']();
    assert.ok(plate.disabled && !plate.hidden);
    window.ABS_USER.economy.rare.game = game;
    const days = [{ name: 'rare', day: 14 }];
    events['abs:reward']({ detail: { days, board: rank } });
    assert.equal(await client(), rank);
    assert.equal(fields.strong.textContent, '12位');
    assert.equal(fields.small.textContent, '128人中');
    events['abs:reward']({ detail: { days } });
    assert.equal(await client(), null);
    assert.ok(plate.hidden);
    assert.deepEqual(calls, []);
    window.ABS_USER = { economy: { rare: { game } } };
    await Promise.all([events['abs:user'](), client(), client()]);
    assert.equal(await client(), rank);
    assert.deepEqual(calls, ['rare-board&day=14&tongue=ja']);
});
