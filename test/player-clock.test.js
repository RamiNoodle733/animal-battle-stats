'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { withClock } = require('../server/player-clock');
const { DAY, FIRST_DAY, dayNumber, dateKey, dayStart, dateAt, latestDay, forward } = require('../lib/game-day.mjs');
const { allowance, answer, trialEndDay } = require('../lib/allowance.mjs');
const { dayIndex, economyState, normalizeEconomy } = require('../lib/economy');
const { untilNext } = require('../astro/src/lib/extreme-diff-day.mjs');
const { nextStreak } = require('../lib/extreme-pay.mjs');
const { games } = require('../lib/daily-run.mjs');
const { weekOf, weekOfDay, weekStart, weekEnd } = require('../astro/src/lib/week.mjs');
const Vote = require('../lib/models/Vote');
const HOUR = 3600000;
const chicago = work => withClock({ 'x-clock': '360', 'x-zone': 'America/Chicago' }, work);

test('Chicago changes all daily games, attempts, gifts, quests and ballots at local midnight', t => {
    const end = Date.parse('2026-12-30T06:00Z');
    let now = end - 7 * HOUR;
    t.mock.method(Date, 'now', () => now);
    chicago(() => {
        const day = dayNumber();
        const used = answer(null, null, 'attempt', now).save;
        const index = dayIndex();
        const saved = { login: { day: index, step: 3, run: 3 }, quests: { day: index, claimed: [0] },
            today: { day: index, n: { vote: 2 } }, ton: { last: day, game: { day } } };
        for (now of [end - 359 * 60000, end - 60000, end]) {
            const changed = now === end;
            const eco = normalizeEconomy(saved);
            const state = economyState(eco);
            assert.equal(dayNumber(), day + Number(changed));
            for (const game of games) {
                if (game === 'ton') assert.equal(Boolean(require('../lib/economy').economySummary(eco).ton.game), !changed);
                else assert.equal(state[game].day, dayNumber(), game);
            }
            assert.equal(state.login.claimable, changed);
            assert.equal(state.login.run, changed ? 4 : 3);
            assert.equal(state.quests[0].claimed, !changed);
            assert.equal(Date.parse(state.resetsAt), changed ? end + DAY : end);
            assert.equal(answer(null, used, 'other', now).accepted, changed);
            assert.equal(Vote.getTodayString(), changed ? '2026-12-30' : '2026-12-29');
        }
        const last = dayNumber(end - 7 * HOUR);
        assert.equal(nextStreak({ last, streak: 8 }, dayNumber(end + 21 * HOUR)).streak, 9);
        const signup = { createdAt: end - 10 * 60000 };
        assert.equal(allowance(signup, 0, end, true).days, 2);
        assert.equal(allowance(signup, 0, end + 2 * DAY, true).left, 5);
        const old = { createdAt: Date.parse('2026-12-28T05:50Z') };
        assert.ok(dayStart(trialEndDay(old)) >= Date.UTC(2026, 11, 31));
    });
});

test('no host zone leaks into requests, including concurrent clocks and old pages', async t => {
    const now = Date.parse('2026-12-29T03:15Z');
    t.mock.method(Date, 'now', () => now);
    const ask = headers => withClock(headers, async () => {
        await new Promise(resolve => setImmediate(resolve));
        return [dateKey(), untilNext(now)];
    });
    for (const [zone, offset, left] of [
        ['Europe/London', 0, '20h 45m'], ['Asia/Kolkata', -330, '15h 15m'],
        ['Australia/Sydney', -660, '9h 45m'], ['Pacific/Honolulu', 600, '6h 45m']
    ]) {
        const [local, old] = await Promise.all([ask({ 'x-clock': String(offset), 'x-zone': zone }), ask({})]);
        assert.deepEqual(local, [offset === 600 ? '2026-12-28' : '2026-12-29', left]);
        assert.deepEqual(old, ['2026-12-29', '20h 45m']);
    }
    for (const bad of ['-841', '721', '360.5', '1e2', ' 360', '360,0', ['300'], null])
        assert.deepEqual(await ask({ 'x-clock': bad }), await ask({}));
});

test('New York browser and server count 23 and 25 hours between midnights', async t => {
    const previous = process.env.TZ;
    process.env.TZ = 'America/New_York';
    global.window = global.document = {};
    t.after(() => {
        if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous;
        delete global.window; delete global.document;
    });
    const device = await import('../lib/game-day.mjs?device');
    let now;
    t.mock.method(Date, 'now', () => now);
    for (const [at, offset, hours] of [['2027-03-14T05:00Z', 300, 23], ['2027-11-07T04:00Z', 240, 25]]) {
        now = Date.parse(at);
        withClock({ 'x-zone': process.env.TZ, 'x-clock': String(offset) }, () => {
            const day = dayNumber(now);
            assert.equal(device.dayNumber(now), day);
            assert.equal(device.dayStart(day), now);
            assert.equal(device.dayStart(day + 1), now + hours * HOUR);
            assert.equal(dayStart(day + 1), device.dayStart(day + 1));
            assert.equal(untilNext(now), hours + 'h 0m');
            assert.equal(dayNumber(now + hours * HOUR - 1), day);
            assert.equal(dayNumber(now + hours * HOUR), day + 1);
        });
    }
});

test('the phone going forward and back keeps one set of attempts', async t => {
    const previous = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    const storage = new Map();
    global.window = global.document = {};
    Object.defineProperty(global, 'localStorage', { configurable: true, value: {
        getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value)
    } });
    t.after(() => {
        if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous;
        delete global.window; delete global.document; delete global.localStorage;
    });
    const phone = await import('../lib/game-day.mjs?phone');
    const now = Date.parse('2026-12-30T02:00Z');
    const first = phone.dayNumber(now);
    phone.syncClock(new Date(now).toUTCString(), first);
    const later = phone.dayNumber(now + 7 * HOUR);
    assert.equal(later, first + 1);
    const spent = answer(null, null, 'once', now, false, false, 'lion', later).save;
    for (const time of [now, now + 7 * HOUR, now - DAY]) {
        assert.equal(phone.dayNumber(time), later);
        assert.equal(answer(null, spent, 'twice', time, false, false, 'lion', phone.dayNumber(time)).accepted, false);
    }
    assert.equal(phone.dayNumber(now + 10 * DAY), dateAt(now, 0) + 1);
});

test('westbound travel and clock reversals cannot reset attempts or streaks', () => {
    const now = Date.parse('2026-12-30T02:00Z');
    const la = dateAt(now, 480), tokyo = dateAt(now, -540);
    assert.equal(la + 1, tokyo);
    const spent = withClock({ 'x-clock': '-540' }, () => answer(null, null, 'one', now).save);
    withClock({ 'x-clock': '480' }, () => {
        assert.equal(answer(null, spent, 'two', now).accepted, false);
        assert.equal(forward(la, spent.day, now), tokyo);
        assert.equal(forward(tokyo + 9, la, now), tokyo + 1);
        assert.equal(forward(la - 9, null, now), tokyo - 2);
    });
});

test('a guest start before midnight stays on yesterday after signup', async t => {
    const User = require('../lib/models/User');
    const { spend } = require('../lib/round-access');
    const now = Date.parse('2026-12-30T06:10Z');
    t.mock.method(Date, 'now', () => now);
    const user = { createdAt: new Date(now - 60000) };
    t.mock.method(User.db, 'transaction', work => work({}));
    t.mock.method(User, 'findById', () => ({ select: () => ({ session: () => user }) }));
    t.mock.method(User, 'updateOne', (_, change) => Object.assign(user, change.$set));
    await chicago(async () => {
        const yesterday = dayNumber(now - 15 * 60000);
        const result = await spend('account', 'attempt', yesterday, 'lion');
        assert.equal(result.accepted, true);
        assert.equal(result.used, 0);
        assert.equal(user.starts.previous.answers.attempt, 'lion');
        assert.equal((await spend('account', 'again', yesterday, 'lion')).accepted, false);
    });
});

test('Tokyo to Los Angeles keeps the account day, reward and streak, even on another device', async t => {
    process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
    process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/clock-test';
    const User = require('../lib/models/User');
    const { accountDay } = require('../server/player-clock');
    const { paying } = require('../lib/lion-pay.mjs');
    const now = Date.parse('2026-12-30T02:00Z');
    t.mock.method(Date, 'now', () => now);
    t.mock.method(require('../lib/auth'), 'getAuthUser', () => ({ id: 'account' }));
    t.mock.method(require('../lib/mongodb'), 'connectToDatabase', async () => {});
    const account = { gameDay: -1 };
    t.mock.method(User, 'findOneAndUpdate', (_, { $max }) => {
        account.gameDay = Math.max(account.gameDay, $max.gameDay);
        return { select: () => ({ lean: async () => account }) };
    });
    const visit = (offset, work) => {
        const headers = { 'x-clock': String(offset) };
        return withClock(headers, async () => {
            await accountDay({ headers, query: { action: 'me' } }, 'auth.js');
            return work();
        });
    };
    const day = await visit(-540, dayNumber);
    const index = FIRST_DAY + day;
    const saved = { login: { day: index, step: 3, run: 3 }, run: { last: day, days: 3, best: 3 },
        today: { day: index, n: { vote: 1 } }, quests: { day: index, claimed: [0] } };
    for (const offset of [480, -540, 480]) await visit(offset, () => {
        assert.equal(dayNumber(), day);
        const state = economyState(normalizeEconomy(saved));
        assert.equal(state.login.claimable, false);
        assert.equal(state.quests[0].claimed, true);
        assert.equal(state.extreme.streak, 3);
        assert.equal(paying([{ at: now / 1000 }], { [index]: 3 }, now).length, 0);
    });
});

test('the cutover keeps every minute offset from Honolulu to Auckland and the original first week', () => {
    const now = Date.UTC(2026, 11, 28, 10, 30);
    const old = Math.floor((now - Date.UTC(2026, 11, 22)) / 86400000);
    for (let offset = -780; offset <= 600; offset++) assert.equal(dateAt(now, offset), old);
    assert.equal(latestDay(now), old + 1);
    assert.equal(old + FIRST_DAY, Math.floor(now / DAY));
    assert.equal(weekOf(Date.parse('2026-12-27T18:01:00-06:00')), 1);
    assert.equal(weekOf(Date.parse('2027-01-03T23:00:00-08:00')), 1);
    assert.equal(weekStart(2), Date.parse('2027-01-04T08:00Z'));
    assert.equal(weekOf(weekEnd(1)), 2);
    assert.deepEqual([5, 6, 12, 13].map(weekOfDay), [0, 1, 1, 2]);
});

test('every page says its clock where an account day can move', () => {
    const fs = require('node:fs');
    // Public counters and lists that never touch an account's day.
    const free = /action=(providers|week|ping|roblox|globe|fight)\b(?!-)/;
    for (const name of fs.readdirSync('astro/src/scripts').filter(file => file.endsWith('.js'))) {
        const code = fs.readFileSync('astro/src/scripts/' + name, 'utf8');
        const calls = code.match(/fetch\(\s*['"`]\/api\/(auth|votes|battles|chat|community|rankings|comments)\b[^'"`]*/g) || [];
        if (calls.some(call => !free.test(call))) assert.match(code, /'X-Clock'/, name);
    }
});

test('a request without a clock reads the account day and never moves it', async t => {
    const { accountDay } = require('../server/player-clock');
    t.mock.method(Date, 'now', () => Date.parse('2026-12-30T01:00Z')); // 7 PM in Chicago, tomorrow in UTC
    t.mock.method(require('../lib/auth'), 'getAuthUser', () => ({ id: 'one' }));
    t.mock.method(require('../lib/mongodb'), 'connectToDatabase', async () => {});
    const User = require('../lib/models/User');
    const account = { gameDay: 7, createdAt: new Date(0) };
    const reply = () => ({ select: () => ({ lean: async () => ({ ...account }) }) });
    t.mock.method(User, 'findById', reply);
    t.mock.method(User, 'findOneAndUpdate', (query, { $max }) => { account.gameDay = Math.max(account.gameDay, $max.gameDay); return reply(); });
    const ask = headers => withClock(headers, async () => { await accountDay({ headers, query: { action: 'me' } }, 'auth.js'); return dayNumber(); });
    await ask({});
    assert.equal(account.gameDay, 7);
    assert.equal(await ask({ 'x-clock': '360', 'x-zone': 'America/Chicago' }), 7);
    assert.equal(await ask({ 'x-clock': '-780', 'x-zone': 'Pacific/Auckland' }), 8);
    assert.equal(account.gameDay, 8);
    assert.equal(await ask({ 'x-clock': '360', 'x-zone': 'America/Chicago' }), 8, 'the furthest day stays');
    account.dareClock = { offset: 360, zone: 'America/Chicago' };
    t.mock.method(User, 'updateOne', (_, change) => Object.assign(account, change.$set));
    await ask({ 'x-clock': '-540', 'x-zone': 'Asia/Tokyo' });
    await ask({});
    assert.deepEqual(account.dareClock, { offset: -540, zone: 'Asia/Tokyo' });
});
