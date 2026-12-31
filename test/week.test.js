'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const mongoose = require('mongoose');
const sift = require('sift');
const { FIRST, WEEK, began, weekOf, weekStart, weekEnd } = require('../astro/src/lib/week.mjs');
const User = require('../lib/models/User');
const RewardClaim = require('../lib/models/RewardClaim');

process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
const db = require.resolve('../lib/mongodb');
require.cache[db] = { id: db, filename: db, loaded: true, exports: { connectToDatabase: async () => {} } };
const { signToken } = require('../lib/auth');
const community = require('../api/community');
const { awardUserReward } = require('../lib/rewards');
const { publicName } = require('../lib/moderation');

const id = (i) => String(i).padStart(24, '0');
const session = (i, expiresIn = 3600) => ({
    authorization: 'Bearer ' + signToken({ userId: id(i), username: 'Player_' + i }, { expiresIn })
});
const value = (row, path) => path.split('.').reduce((obj, key) => obj?.[key], row);

function table(t, now = FIRST + 1000) {
    t.mock.method(Date, 'now', () => now);
    const users = [100, 80, 80, 80, 25, 0, 500, null].map((xp, i) => ({
        _id: id(i), username: 'Player_' + i, displayName: 'Display_' + i, requiresUsernameChange: i === 2,
        level: i === 1 ? 10 : 2, lifetimeXp: i < 3 ? 999 : i * 100, xp: 5, battlePoints: 987654,
        profileAnimal: 'Orca', createdAt: new Date(FIRST - i), economy: { title: 'title_rookie' },
        week: xp === null ? undefined : { n: i === 6 ? 2 : 1, xp, at: new Date(FIRST + (i === 1 ? 3 : 1)) }
    })).reverse();
    t.mock.method(User.Query.prototype, 'exec', async function () {
        const matches = users.filter(sift(this.getFilter()));
        if (this.op === 'countDocuments') return matches.length;
        if (this.op === 'findOne') return matches[0] || null;
        const { sort, skip = 0, limit } = this.getOptions();
        if (sort) {
            assert.ok(limit > 0 && limit <= 101);
            matches.sort((a, b) => {
                for (const [key, direction] of Object.entries(sort)) {
                    const x = value(a, key), y = value(b, key);
                    if (x < y || x > y) return x < y ? -direction : direction;
                }
                return 0;
            });
        }
        return matches.slice(skip, limit ? skip + limit : undefined);
    });
    return users;
}

function privateBalance(body) {
    assert.doesNotMatch(JSON.stringify(body), /"battlePoints"|"wallet"|"bp"|987654/);
}

async function get(query, headers = {}, handler = community) {
    const res = {
        headers: {},
        setHeader(key, val) { this.headers[key] = val; },
        getHeader(key) { return this.headers[key]; },
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; }
    };
    await handler({ method: 'GET', query, headers }, res);
    assert.equal(res.code, 200);
    assert.equal(res.body.success, true);
    if (query.action === 'week') assert.equal(res.headers['Cache-Control'], 'private, no-store');
    privateBalance(res.body);
    return res.body;
}
const place = async (xp, headers) => (await get({ action: 'week', xp }, headers)).data;
const board = (board, page) => get({ action: 'leaderboard', board, ...page });

test('weekly clock changes at the exact UTC millisecond, including before launch', () => {
    assert.equal(FIRST, Date.UTC(2026, 11, 28));
    assert.equal(WEEK, 604800000);
    for (const n of [-1, 0, 1, 2, 32, 53]) {
        const start = FIRST + WEEK * (n - 1) + (n > 1 ? 8 * 3600000 : 0);
        assert.equal(weekStart(n), start);
        assert.equal(weekEnd(n), start + WEEK + (n === 1 ? 8 * 3600000 : 0));
        assert.equal(weekOf(start - 1), n - 1);
        assert.equal(weekOf(start), n);
        assert.equal(weekOf(weekEnd(n) - 1), n);
        assert.equal(began(start), n >= 1);
    }
});

test('before launch the first week is described but nobody has a place', async (t) => {
    table(t, FIRST - 1);
    const week = { n: 1, starts: FIRST, ends: weekEnd(1), began: false };
    assert.deepEqual(await board('week'), { success: true, board: 'week', week, count: 0, nextOffset: null, data: [] });
    for (const headers of [{}, session(0)]) {
        assert.deepEqual(await place('50', headers), { week, players: 0, place: null, xp: 0, missing: null, next: null, rows: [] });
    }
    assert.equal((await board()).count, 8);
});

test('the all-time table skips moved accounts before counting and paging', async t => {
    const users = table(t);
    const moved = users.find(u => u._id === id(7));
    moved.movedTo = id(1);
    moved.lifetimeXp = 0;
    const all = await board('all', { limit: '7' });
    assert.equal(all.count, 7);
    assert.equal(all.nextOffset, null);
    assert.ok(!all.data.some(row => row.username === moved.displayName));
    assert.equal((await board('all', { offset: '7' })).count, 0);
});

test('both tables page across ties, with only public fields and moderated names', async (t) => {
    const users = table(t);
    const indexes = User.schema.indexes().map(([keys]) => keys);
    assert.ok(indexes.some(keys => JSON.stringify(keys) === JSON.stringify({ 'week.n': 1, 'week.xp': -1, 'week.at': 1, _id: 1 })));
    assert.ok(indexes.some(keys => JSON.stringify(keys) === JSON.stringify({ lifetimeXp: -1, _id: 1 })));
    const first = await board('week', { limit: '2' });
    const rest = await board('week', { offset: '2' });
    assert.equal(first.nextOffset, 2);
    assert.equal(rest.nextOffset, null);
    assert.deepEqual([...first.data, ...rest.data].map(r => [r.rank, r.rankedXp, r.username]), [
        [1, 100, 'Display_0'], [2, 80, publicName(users.find(u => u._id === id(2)))],
        [3, 80, 'Display_3'], [4, 80, 'Display_1'], [5, 25, 'Display_4']
    ]);
    assert.equal(first.data[1].profileUrl, null);
    assert.deepEqual(Object.keys(first.data[0]).sort(), ['level', 'place', 'profileAnimal', 'profileUrl', 'rank', 'rankedXp', 'title', 'username']);
    const all = await board();
    assert.deepEqual(all, await board('all'));
    assert.equal(all.board, 'all');
    assert.deepEqual(all.data.slice(0, 2).map(r => r.username), ['Display_0', 'Display_1']);
    for (const row of all.data) {
        assert.equal(row.lifetimeXp, row.rankedXp);
        for (const key of ['xp', 'xpForNextLevel', 'xpProgress', 'joinedAt']) assert.ok(key in row);
    }
});

test('first, tied, middle and last places show the nearest rows and the XP to move ahead', async (t) => {
    table(t);
    for (const [i, rank, neighbors, missing] of [[0, 1, [1, 2, 3], null], [2, 2, [1, 2, 3], 21],
        [3, 3, [2, 3, 4], 1], [1, 4, [3, 4, 5], 1], [4, 5, [3, 4, 5], 56]]) {
        const result = await place('20000', session(i));
        assert.equal(result.players, 5);
        assert.equal(result.place, rank);
        assert.equal(result.missing, missing);
        assert.deepEqual(result.rows.map(r => [r.rank, r.you]), neighbors.map(n => [n, n === rank]));
        assert.equal(result.rows.find(r => r.you).rankedXp, result.xp);
        if (rank === 1) assert.equal(result.next, null);
        else {
            const { username, profileUrl, profileAnimal, level, rankedXp } = result.rows.find(r => r.rank === rank - 1);
            assert.deepEqual(result.next, { username, profileUrl, profileAnimal, level, place: result.rows.find(r => r.rank === rank - 1).place, xp: rankedXp });
        }
    }
    for (const i of [5, 6, 7]) assert.equal((await place('20000', session(i))).place, null);
    const cookie = 'abs_auth_token=' + session(3).authorization.slice(7);
    assert.equal((await place('20000', { cookie })).place, 3);
});

test('a guest follows all ties, including with an expired or revoked session', async (t) => {
    const users = table(t);
    const guest = await place('80');
    assert.deepEqual([guest.players, guest.place, guest.missing], [5, 5, 1]);
    assert.deepEqual(guest.rows.map(r => [r.username, r.rank, r.you]), [
        ['Display_1', 4, false], [null, 5, true], ['Display_4', 6, false]
    ]);
    assert.equal(guest.rows[1].profileUrl, null);
    assert.deepEqual(await place('80', session(0, -1)), guest);
    users.find(u => u._id === id(0)).passwordChangedAt = new Date(Date.now() + 2000);
    assert.deepEqual(await place('80', session(0)), guest);
    assert.equal((await place('20000')).place, 1);
    assert.deepEqual((await place('1')).rows.map(r => r.rank), [4, 5, 6]);
    for (const xp of [undefined, null, '', ' ', '0', '-1', '1.5', '2e2', '0x10', '20001', '12xp', ['80'], { $gt: 1 }]) {
        const data = await place(xp);
        assert.deepEqual([data.place, data.xp, data.next, data.missing, data.rows], [null, 0, null, null, []]);
    }
});

test('an empty week has room for a guest without adding them to the count', async (t) => {
    table(t, weekStart(3));
    const data = await place('142');
    assert.deepEqual([data.place, data.players, data.rows.length, data.rows[0].you, data.missing], [1, 0, 1, true, null]);
    assert.equal((await place('142', session(0))).place, null);
});

test('home returns the same first three as the table or the same neighbors as a game in a single response', async (t) => {
    const users = table(t);
    const home = async (xp, headers) => (await get({ action: 'week', home: '1', xp }, headers)).data;
    const leaders = (await board('week', { limit: '3' })).data;
    assert.deepEqual((await home()).rows, leaders);
    assert.deepEqual((await home('250', session(5))).rows, leaders);
    assert.deepEqual(await home('80'), await place('80'));
    for (const i of [0, 2, 1, 4]) assert.deepEqual(await home(undefined, session(i)), await place(undefined, session(i)));
    for (const size of [2, 1, 0]) {
        for (const user of users) if (!leaders.slice(0, size).some(row => row.username === publicName(user))) user.week = undefined;
        assert.deepEqual((await home()).rows, leaders.slice(0, size));
    }
});

test('only positive grants enter the current week on the same save and session', async (t) => {
    const user = new User({ level: 90, lifetimeXp: 1000 });
    assert.equal(user.week, undefined);
    const transaction = { withTransaction: work => work(), endSession() {} };
    t.mock.method(mongoose, 'startSession', async () => transaction);
    t.mock.method(User, 'findById', () => ({ session: async () => user }));
    t.mock.method(RewardClaim, 'create', async (_, options) => assert.equal(options.session, transaction));
    const saved = [];
    t.mock.method(user, 'save', async ({ session }) => {
        assert.equal(session, transaction);
        saved.push(user.week?.toObject());
    });
    const vote = now => awardUserReward({ userId: user._id, action: 'vote', sourceId: String(saved.length + 1), now });
    await vote(FIRST - 1);
    assert.equal(saved[0], undefined);
    await vote(FIRST);
    await vote(FIRST + 1);
    assert.deepEqual(saved.at(-1), { n: 1, xp: 10, at: new Date(FIRST + 1) });
    user.economy.today.n['paid:vote'] = 30;
    await vote(FIRST + 2);
    assert.deepEqual(saved.at(-1), saved.at(-2));
    await vote(weekEnd(1));
    assert.deepEqual(saved.at(-1), { n: 2, xp: 5, at: new Date(weekEnd(1)) });
    assert.equal(user.lifetimeXp, 1020);
});

test('public profile, presence, chat, feed, comments and league keep balances private', async (t) => {
    const users = table(t);
    const collector = users.find(user => user._id === id(0));
    collector.economy.extreme = { sets: ['bears'] };
    collector.economy.place = 'gold';
    collector.gameDay = require('../lib/game-day.mjs').dayNumber();
    const mock = (model, rows) => t.mock.method(require('../lib/models/' + model).Query.prototype, 'exec', async function () {
        const found = rows.filter(sift(this.getFilter()));
        if (this.op === 'countDocuments') return found.length;
        return this.op === 'findOne' ? found[0] : found;
    });
    mock('PlayerNumbers', [{ _id: 'extreme-diff', players: [] }]);
    mock('ExtremeRound', [0, 1].map(age => ({ u: collector._id, d: collector.gameDay - age, r: null, x: 1,
        p: [age ? 'leopard' : 'jaguar'], o: ['elk'], g: 'exxxxxx', s: 100, h: [3] })));
    mock('Presence', [{ userId: id(0), lastSeen: new Date(Date.now()), page: '/' }]);
    const message = { _id: id(8), parentId: null, authorId: id(0), isHidden: false, content: 'test' };
    mock('ChatMessage', [message]);
    mock('Comment', [message]);
    const profile = await get({ action: 'user', username: 'Player_0' }, {}, require('../api/auth'));
    assert.equal(profile.data.user.username, 'Player_0');
    assert.equal(profile.data.user.set, 'bears');
    assert.equal(profile.data.user.place, 'gold');
    assert.equal(profile.data.user.collection.count, 1);
    const binder = await get({ action: 'collection', username: 'Player_0' }, {}, require('../api/auth'));
    assert.deepEqual(binder.data.cards, { leopard: { from: 'extreme', hp: 3, rim: 'silver' } });
    assert.equal(binder.data.count, 1);
    assert.equal((await get({ action: 'presence' })).data.length, 1);
    for (const [handler, query] of [['chat', {}], ['chat', { feed: 'true' }], ['comments', {}]]) {
        assert.equal((await get(query, {}, require('../api/' + handler))).data.length, 1);
    }
    const code = 'k7m2x9p';
    mock('League', [{ _id: code, name: 'Team' }]);
    mock('LeagueMember', [{ _id: code + ':123456789012', league: code, name: 'Player', days: [[6, 10, '']], sum: 10, played: 1, battlePoints: 987654 }]);
    const league = await require('../lib/leagues').table(code);
    assert.equal(league.rows.length, 1);
    privateBalance(league);

    mock('SiteActivity', []);
    t.mock.method(require('../lib/models/SiteActivity'), 'aggregate', async () => []);
    mock('DeletedAccount', []);
    const original = process.env.ABS_OWNER_USER_IDS;
    t.after(() => {
        if (original === undefined) delete process.env.ABS_OWNER_USER_IDS;
        else process.env.ABS_OWNER_USER_IDS = original;
    });
    process.env.ABS_OWNER_USER_IDS = id(9);
    const details = await require('../lib/admin').playerDetails({ _id: id(9), role: 'admin' }, 'Player_0');
    assert.equal(details.private.lifetimeXp, 999);
});

test('the shared clock ships in the standalone server bundle', () => {
    const source = fs.readFileSync(require.resolve('../scripts/render/package-render.js'), 'utf8');
    assert.match(source, /const RUNTIME_FILES = \[[^\]]*'astro\/src\/lib\/week\.mjs'/);
});

test('prestige preserves both ranks and shows the same climb in the nearby rows', async t => {
    const users = table(t);
    const user = users.find(row => row._id === id(0));
    const cap = require('../lib/xpSystem').totalXpForLevel(100);
    user.lifetimeXp = cap + 3973;
    users.find(row => row._id === id(1)).lifetimeXp = user.lifetimeXp;
    const before = await board('all');
    Object.assign(user, { prestige: 1, prestigeFrom: cap, level: 52, xp: 38 });
    const all = await board('all');
    const weekly = await board('week');
    const near = await place(undefined, session(1));
    assert.equal(before.data[0].username, all.data[0].username);
    for (const row of [all.data[0], weekly.data[0], (await place(undefined, session(0))).rows[0]]) {
        assert.deepEqual([row.level, row.prestige], [52, 1]);
    }
    assert.equal(near.place, 4);
    assert.equal(weekly.data[0].rankedXp, 100);
    assert.equal(all.data[0].rankedXp, user.lifetimeXp);
});
