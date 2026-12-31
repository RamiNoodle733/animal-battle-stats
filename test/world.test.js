'use strict';

// "3rd on today's leaderboard" (lib/world.js), with a list in place of the database. scripts/extreme-world.proof.cjs does
// the same against a real MongoDB: fifty people in one second, a guest who signs up, two devices, a thousand people.

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/world-test';

const ExtremeFinish = require('../lib/models/ExtremeFinish');
const Crowd = require('../lib/models/ExtremeCrowd');
const Bucket = require('../lib/models/RateLimitBucket');
const PlayerNumbers = require('../lib/models/PlayerNumbers');
const User = require('../lib/models/User');
const world = require('../lib/world');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');

const DAY = 5;
const NOON = dayStart(DAY) + 12 * 3600000;
const TOKEN = 'a1b2c3d4e5f6a7b8a1b2c3d4e5f6a7b8';

// The one question lib/world.js asks about a day, answered from a list.
async function withFinishers(rows, users, work) {
    const before = [ExtremeFinish.aggregate, User.find, PlayerNumbers.findById, Crowd.findById];
    Crowd.findById = () => ({ lean: async () => null });
    PlayerNumbers.findById = () => ({ lean: async () => ({ players: [null, ...users.map(({ _id }) => _id)] }) });
    ExtremeFinish.aggregate = async ([{ $match: { day } }, { $facet: { listed: [who, { $group: group }], top: [same] } }]) => {
        assert.deepEqual([who, same], Array(2).fill({ $match: { userId: { $ne: null } } }), 'only accounts are on the list');
        const finished = rows.filter((row) => row.day === day).length;
        const all = rows.filter((row) => row.day === day && row.userId).sort((a, b) => b.score - a.score || a.at - b.at);
        const mine = group.above.$sum.$cond[0].$gt[1];
        return [{ all: finished ? [{ finished }] : [], listed: all.length ? [{ players: all.length, best: all[0].score, above: all.filter(({ score }) => score > mine).length, below: all.filter(({ score }) => score < mine).length }] : [], top: all.slice(0, 10) }];
    };
    User.find = () => ({ select: () => ({ lean: async () => users }) });
    try { return await work(); } finally { [ExtremeFinish.aggregate, User.find, PlayerNumbers.findById, Crowd.findById] = before; }
}

// Run the real replay and Mongoose update casting. Only the collections are in memory.
test('one anonymous daily count per finisher, shared only after ten', {
    skip: !require('node:fs').existsSync(require('node:path').join(__dirname, '../dist/data/animals-lite.json'))
}, async t => {
    const day = 2, now = dayStart(day) + 3600000;
    const picks = ['jackal', 'proboscis-monkey', 'nautilus', 'belgian-malinois', 'bighorn-sheep', 'hammerhead-shark', null];
    const game = await world.fought(day, picks, now);
    const users = Array.from({ length: 6 }, (_, i) => ({ _id: String(i + 1).padStart(24, '0'), username: 'player' + i }));
    const rows = [];
    const submit = (i, extra = {}) => world.finish({ day, picks, token: TOKEN + i, address: 'local', ...extra }, now);
    const account = (i, device, extra) => submit(device, { userId: users[i]._id, ...extra });
    const find = id => rows.find(row => row._id === id);
    const write = ({ _id }, update) => {
        const old = find(_id);
        const row = old || { _id, ...update.$setOnInsert };
        if (!old) rows.push(row);
        Object.assign(row, update.$set);
        for (const key of Object.keys(update.$unset || {})) delete row[key];
        return { upsertedCount: Number(!old) };
    };
    t.mock.method(ExtremeFinish.collection, 'findOne', async ({ _id }) => find(_id) || null);
    t.mock.method(ExtremeFinish.collection, 'updateOne', async (...args) => write(...args));
    t.mock.method(ExtremeFinish.collection, 'deleteOne', async ({ _id }) => {
        const row = find(_id);
        if (row) rows.splice(rows.indexOf(row), 1);
        return { deletedCount: Number(Boolean(row)) };
    });
    t.mock.method(ExtremeFinish.collection, 'findOneAndUpdate', async (filter, update) => {
        const old = find(filter._id);
        const before = old && { ...old };
        write(filter, update);
        return before || null;
    });
    t.mock.method(Bucket, 'findOneAndUpdate', () => ({ lean: async () => ({ count: 1 }) }));
    t.mock.method(User, 'findById', id => ({ select: () => ({ lean: async () => users.find(u => u._id === id) }) }));
    const totals = { _id: day, n: 0, x: {}, p: {} };
    let fail = false;
    const writes = t.mock.method(Crowd.collection, 'updateOne', async ({ _id }, update) => {
        if (fail) throw Error('unavailable');
        for (const [path, amount] of Object.entries(update.$inc)) {
            const keys = path.split('.');
            const key = keys.pop();
            const dest = keys.reduce((object, name) => object[name] ||= {}, totals);
            dest[key] = (dest[key] || 0) + amount;
        }
        for (const key of Object.keys(update.$setOnInsert || {})) totals.p[key.split('.')[1]] ||= {};
        return { upsertedCount: Number(totals.n === 1) };
    });
    await withFinishers(rows, users, async () => {
        const reads = [];
        Crowd.findById = (id, fields) => ({ lean: async () => { reads.push(fields); return totals; } });
        for (let i = 0; i < 9; i++) assert.ok(!('crowd' in await submit(i)));
        assert.equal(totals.n, 9);
        assert.ok(!('rare' in await world.today(now)));
        assert.deepEqual(reads.at(-1), { n: 1, x: 1 });
        const [a, b] = await Promise.all([submit(9), submit(9)]);
        const expected = { rare: [100, 100, 100, 100, 100, 100, 0], same: [9, 9, 9, 9, 9, 9, null] };
        assert.deepEqual((a.crowd || b.crowd), expected);
        assert.deepEqual((await submit(9)).crowd, expected);
        assert.equal(writes.mock.callCount(), 10);
        assert.deepEqual(writes.mock.calls[0].arguments[0], { _id: day });
        assert.equal(writes.mock.calls[0].arguments[2].upsert, true);
        assert.deepEqual(totals.p[6], {});
        assert.equal(totals.p[0].jackal, 10);
        assert.equal(totals.n, 10);
        const before = reads.length;
        assert.ok(!('rare' in await world.today(now + 1000)));
        const start = await world.today(now + 6000);
        assert.equal(reads.length, before + 1);
        assert.deepEqual(start.rare, expected.rare);
        assert.doesNotMatch(JSON.stringify(start), /jackal|nautilus|crowd|"p":|same/);
        assert.ok(!('crowd' in await submit(9, { picks: ['impossible'] })));
        assert.deepEqual((await account(0, 9)).crowd, expected);
        await account(0, 10);
        await submit(9); // stale guest request after sign-in
        assert.equal(totals.n, 10);
        await Promise.all([account(1, 11), account(1, 12)]);
        await Promise.all([account(2, 13), submit(13)]);
        assert.equal(totals.n, 12);
        users[3].role = 'moderator';
        const staff = await account(3, 14);
        assert.equal(staff.mine.staff, true);
        assert.deepEqual(staff.crowd.same, [12, 12, 12, 12, 12, 12, null], 'staff see the numbers and stand in none of them');
        assert.equal(totals.n, 12);
        assert.equal(find(world.guestRow(day, TOKEN + 14)), undefined);
        const different = ['golden-eagle', ...picks.slice(1)];
        const mixed = await submit(18, { picks: different });
        assert.equal(mixed.crowd.same[0], 0);
        assert.equal(mixed.crowd.rare[0], 92);
        assert.equal((await submit(19, { picks: different })).crowd.same[0], 1);
        users[4].economy = { extreme: { days: [[day, game.score]] } };
        const mismatch = await account(4, 15, { picks: [null, ...picks.slice(1)] });
        assert.equal(mismatch.mine.score, game.score);
        assert.ok(!('crowd' in mismatch));
        assert.equal(totals.n, 14);
        users[5].economy = users[4].economy;
        const short = (await account(5, 16)).crowd;
        assert.deepEqual(short.same, Array(7).fill(null), 'one finisher was never counted, so nobody hears that nobody else sent it');
        assert.equal(short.rare[0], 87);
        assert.ok(!('crowd' in await account(5, 16, { picks: [] })));
        fail = true;
        const missed = await submit(17);
        assert.equal(missed.mine.score, game.score);
        assert.ok(!('crowd' in missed));
        assert.equal(totals.n, 15);
        assert.ok(!('rare' in await world.today(now + 11500)), 'two of 17 are missing: too many for a share');
        totals.n = 300;
        totals.x = [0, 1, 299, 300, 121, 124, 128];
        assert.deepEqual((await world.today(now + 18000)).rare, [0, 1, 99, 100, 40, 41, 43]);
    });
});

test('same world URL, different player days, including an overnight finish', async () => {
    const { withClock } = require('../server/player-clock');
    const now = dayStart(6) + 2 * 3600000;
    await withFinishers([{ day: 5 }], [], async () => {
        const read = offset => withClock({ 'x-clock': offset }, () => world.today(now));
        const [west, east, again] = await Promise.all([read('360'), read('-540'), read('360')]);
        assert.deepEqual([west.day, east.day, again.day], [5, 6, 5]);
        assert.deepEqual([west.finished, east.finished], [1, 0]);
    });
    withClock({ 'x-clock': '360' }, () => {
        const start = dayStart(6) - 5 * 60000;
        assert.equal(world.counts(5, start), true);
        assert.equal(world.counts(5, start + 15 * 60000), true);
        assert.equal(world.counts(5, start + 36 * 60000), false);
    });
});

test('a day can be finished while it is on and for 30 minutes after, and no other day', () => {
    assert.equal(world.counts(DAY, dayStart(DAY)), true);
    assert.equal(world.counts(DAY, dayStart(DAY + 1) - 1), true);
    assert.equal(world.counts(DAY, dayStart(DAY + 1) + 30 * 60000), true);
    assert.equal(world.counts(DAY, dayStart(DAY + 1) + 30 * 60000 + 1), false);
    assert.equal(world.counts(DAY, dayStart(DAY) - 1), false);
    for (const odd of [undefined, null, '5', 5.5, NaN, { $gt: 0 }, [5]]) assert.equal(world.counts(odd, NOON), false, String(odd));
});

test('a guest is a row nobody can follow from one day to the next', () => {
    const [today, tomorrow] = [world.guestRow(DAY, TOKEN), world.guestRow(DAY + 1, TOKEN)];
    assert.match(today, /^5:g:[0-9a-f]{32}$/);
    assert.ok(!today.includes(TOKEN));
    assert.notEqual(today.split(':')[2], tomorrow.split(':')[2]);
    for (const odd of [undefined, null, '', 'short', 'x'.repeat(65), 'a b c d e f g h i j', { $gt: '' }, [TOKEN], 5]) assert.equal(world.guestRow(DAY, odd), null, String(odd));
});

test('ties share the better place, and nobody is placed past the number of people', async () => {
    const rows = [500, 500, 400, 400, 100].map((score, at) => ({ _id: `r${at}`, day: DAY, score, at, userId: `u${at}` }));
    await withFinishers(rows, [], async () => {
        const { finished, players, best, top, mine } = await world.standing(DAY, { row: 'r3', score: 400 });
        assert.deepEqual([finished, players, best, mine.place, mine.below], [5, 5, 500, 3, 1]);
        assert.deepEqual(top.map(({ place }) => place), [1, 1, 3, 3, 5]);
        assert.deepEqual(top.map(({ you }) => you), [false, false, false, true, false]);
        const empty = await world.standing(DAY + 1);
        assert.deepEqual([empty.finished, empty.players, empty.best, empty.top, empty.mine], [0, 0, null, [], null]);
    });
});

test('only accounts are on the list: a guest sees which place their score would get, and nobody else sees the guest', async () => {
    const rows = [['g1', 700], ['u1', 500], ['g2', 400], ['u2', 400], ['u3', 300], ['g3', 100]].map(([who, score], at) => ({ _id: who, day: DAY, score, at, userId: who[0] === 'u' ? who : null }));
    const list = ({ top }) => top.map(({ place, score, you }) => [place, score, you]);
    await withFinishers(rows, [], async () => {
        const seen = await world.standing(DAY);
        assert.deepEqual([seen.finished, seen.players, seen.best], [6, 3, 500], 'everybody is counted, the best is the best on the list');
        assert.deepEqual(list(seen), [[1, 500, false], [2, 400, false], [3, 300, false]]);
        const best = await world.standing(DAY, { row: 'g1', score: 700, guest: true });
        assert.deepEqual([best.mine.place, best.mine.guest], [1, true]);
        assert.deepEqual(list(best), [[1, 700, true], [2, 500, false], [3, 400, false], [4, 300, false]], 'the others move down, as they would');
        const tied = await world.standing(DAY, { row: 'g2', score: 400, guest: true });
        assert.deepEqual(list(tied), [[1, 500, false], [2, 400, false], [2, 400, true], [4, 300, false]]);
        assert.deepEqual(list(await world.standing(DAY, { row: 'g3', score: 100, guest: true })).at(-1), [4, 100, true]);
        const staff = await world.standing(DAY, { row: 'boss', score: 450, staff: true });
        assert.deepEqual([staff.mine.place, staff.mine.staff, list(staff).length], [2, true, 3], 'staff are told, and stay off');
    });
    await withFinishers(rows.filter(({ userId }) => !userId), [], async () => {
        assert.deepEqual([(await world.standing(DAY)).finished, (await world.standing(DAY)).top], [3, []]);
        assert.deepEqual(list(await world.standing(DAY, { row: 'g2', score: 400, guest: true })), [[1, 400, true]]);
    });
});

test('an account past the tenth place still sees itself, under the ten', async () => {
    const rows = Array.from({ length: 14 }, (_, at) => ({ _id: `u${at}`, day: DAY, score: 600 - at * 10, at, userId: `u${at}` }));
    await withFinishers(rows, [], async () => {
        const { top } = await world.standing(DAY, { row: 'u12', score: 480, animal: 'Otter' });
        assert.deepEqual([top.length, top[9].place, top[10].place, top[10].you, top[10].animal], [11, 10, 13, true, 'Otter']);
    });
});

test('a name that is hidden stays hidden, and nothing else about anybody goes out', async () => {
    const someone = { _id: '64f0a1b2c3d4e5f60718293a', username: 'rude_name', displayName: 'Rude', email: 'kid@example.test', requiresUsernameChange: true, profileAnimal: 'Gorilla' };
    const open = { _id: '64f0a1b2c3d4e5f60718293b', username: 'MossGames', displayName: 'Moss Games', email: 'moss@example.test', profileAnimal: 'Otter', level: 8, prestige: 1, prestigeFrom: 14155, lifetimeXp: 18128, economy: { place: 'forest' } };
    const rows = [[someone._id, 600], [open._id, 500], [null, 700]].map(([userId, score], at) => ({ _id: `${DAY}:x:${at}`, day: DAY, score, at, userId }));
    await withFinishers(rows, [someone, open], async () => {
        const answer = await world.standing(DAY);
        assert.deepEqual(answer.top.map(({ username, animal, number }) => [username, animal, number]), [[null, 'Gorilla', null], ['MossGames', 'Otter', 3]]);
        assert.equal(answer.next, 4, 'the number a new player gets');
        assert.deepEqual(Object.keys(answer.top[0]).sort(), ['animal', 'name', 'number', 'person', 'place', 'score', 'username', 'you']);
        assert.deepEqual(answer.top.map(row => row.person), [{ level: 1, place: null }, { level: 52, prestige: 1, place: 'forest' }]);
        assert.doesNotMatch(JSON.stringify(answer), /rude|example\.test|64f0a1b2|:x:/i);
    });
});

test('a guest is counted from our own pages, and from nowhere else', async () => {
    const swapped = ['../lib/mongodb', '../api/auth'].map((name) => [require.resolve(name), require.cache[require.resolve(name)]]);
    require.cache[swapped[0][0]] = { id: swapped[0][0], filename: swapped[0][0], loaded: true, exports: { connectToDatabase: async () => {} } };
    delete require.cache[swapped[1][0]];
    const finish = world.finish;
    const asked = [];
    world.finish = async (game) => { asked.push(game); return game.day === DAY ? { day: DAY } : null; };
    const send = async (origin, body) => {
        const answer = { statusCode: 200, headers: {}, setHeader() {}, getHeader() {}, status(code) { this.statusCode = code; return this; }, json(data) { this.body = data; return this; }, end() { return this; } };
        await require('../api/auth')({ method: 'POST', query: { action: 'world' }, headers: { host: 'animalbattlestats.com', 'content-type': 'application/json', ...(origin && { origin }) }, body, socket: { remoteAddress: '10.0.0.1' } }, answer);
        return answer.statusCode;
    };
    try {
        const game = { day: DAY, picks: ['goose'], token: TOKEN, score: 700 };
        assert.equal(await send('https://animalbattlestats.com', game), 200);
        assert.deepEqual(Object.keys(asked[0]).sort(), ['address', 'day', 'picks', 'token', 'userId'], 'a score somebody sends is not even read');
        assert.equal(await send('https://animalbattlestats.com', { ...game, day: DAY - 1 }), 400, 'a day that is over');
        assert.equal(await send('https://example.com', game), 403);
        assert.equal(await send(null, game), 403);
        assert.equal(asked.length, 2);
    } finally {
        world.finish = finish;
        for (const [name, before] of swapped) if (before) require.cache[name] = before; else delete require.cache[name];
    }
});

test('staff are told apart by their role', () => {
    assert.deepEqual(['admin', 'moderator', 'user', undefined].map((role) => world.isStaff({ role })), [true, true, false, false]);
});
