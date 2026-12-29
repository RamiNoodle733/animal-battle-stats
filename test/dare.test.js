'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const { runInNewContext } = require('node:vm');
const { randomUUID } = require('node:crypto');
const { createRequire } = require('node:module');
const { withClock } = require('../server/player-clock');
const { dayNumber, dayStart, DAY } = require('../lib/game-day.mjs');
const { answer, allowance, FRIENDS, ACCOUNT, GIFT } = require('../lib/allowance.mjs');
const { answers, dealExtra, validFirst } = require('../astro/src/lib/extreme-diff.mjs');
const { fightAll, loadFighters } = require('../lib/extreme');
const { linkPreview } = require('../server/player-links');
const { addRounds, newRounds } = require('../lib/extreme-pay.mjs');
const User = require('../lib/models/User');
const Bucket = require('../lib/models/RateLimitBucket');
const Notice = require('../lib/models/Notice');
const pools = require('../data/extreme-diff-fighters.json');
const day = 17;
const animal = require('../data/first-fights.json').find(s => validFirst(day, pools, s));
const built = { skip: !fs.existsSync('dist/data/animals-lite.json') };
const engine = require('../js/battle-engine');
const start = n => 'extra-' + n + '-' + 'b'.repeat(24);
const owner = String(new User()._id);
const local = { 'x-clock': '360', 'x-zone': 'America/Chicago' };
const away = { 'x-clock': '-540', 'x-zone': 'Asia/Tokyo' };

// Exercise the real deal, rate limiter, account clock, action and notices. Only Mongo and tally are local doubles.
async function setup(t) {
    t.mock.method(require('../lib/vip'), 'vipSettings', () => ({}));
    const { handleDare } = require('../lib/dare');
    let time = dayStart(day + 1) + 6 * 3600000 - 1000;
    t.mock.method(Date, 'now', () => time);
    const user = { _id: owner, signupDay: 0, gameDay: day,
        starts: { day, starts: [1, 2, 3, 4, 42].map(start), animals: { [start(42)]: animal } } };
    const query = data => ({ select: () => ({ lean: async () => data, session: async () => data }) });
    const notices = new Map(), tally = [], buckets = new Map();
    t.mock.method(globalThis, 'fetch', async (_, options) => { tally.push(options.body); });
    t.mock.method(User.db, 'transaction', fn => fn({}));
    t.mock.method(User, 'findById', () => query(user));
    t.mock.method(User, 'findOne', filter => query(user.dareCode === filter.dareCode &&
        user.dareRounds?.includes(filter.dareRounds) ? structuredClone(user) : null));
    t.mock.method(User, 'updateOne', async (filter, update) => {
        if (filter.dareCode && user.dareCode) return { matchedCount: 0 };
        Object.assign(user, update.$set);
        for (const [key, value] of Object.entries(update.$addToSet || {})) user[key] = [...new Set([...(user[key] || []), value])];
        return { matchedCount: 1 };
    });
    t.mock.method(Notice, 'updateOne', async (filter, update) => {
        if (!notices.has(filter._id) && update.$setOnInsert) notices.set(filter._id, update.$setOnInsert);
        if (update.$set) Object.assign(notices.get(filter._id), update.$set);
    });
    t.mock.method(Bucket, 'findOneAndUpdate', (filter, change) => ({ lean: async () => {
        const key = filter._id;
        const bucket = buckets.get(key) || { count: 0, ...change.$setOnInsert };
        if (bucket.count >= filter.count.$lt) return null;
        bucket.count += change.$inc.count;
        buckets.set(key, bucket);
        return bucket;
    } }));
    // Apply the guard and update in one turn, after concurrent lookups have already seen the same old state.
    t.mock.method(User, 'findOneAndUpdate', (filter, [update], options) => {
        const { dare, dareMarks } = update.$set;
        const [kept, marks] = dareMarks.$slice[0].$concatArrays;
        assert.deepEqual([kept, dareMarks.$slice[1]], [{ $ifNull: ['$dareMarks', []] }, -40]);
        assert.equal(options.updatePipeline, true);
        assert.deepEqual(filter.dareMarks.$nin.slice(1), marks);
        assert.deepEqual(filter.$or[0], { 'dare.day': { $exists: false } });
        assert.equal(filter.$or[1]['dare.day'].$lt, dare.day);
        assert.equal(filter.$or[2]['dare.day'], dare.day);
        assert.deepEqual(dare.friends.$cond, [{ $eq: ['$dare.day', dare.day] }, { $add: ['$dare.friends', 1] }, 1]);
        if (user.dareMarks.some(key => filter.dareMarks.$nin.includes(key)) || user.dare?.day > dare.day ||
            (user.dare?.day === dare.day && user.dare.friends >= filter.$or[2]['dare.friends'].$lt)) return query(null);
        user.dareMarks.push(...marks);
        user.dare = { ...dare, friends: user.dare?.day === dare.day ? user.dare.friends + 1 : 1 };
        return query({ dare: user.dare });
    });

    const fighters = await loadFighters();
    const fights = dealExtra(42, pools, animal);
    const picks = answers(engine, fighters, fights).map(row => row.slug);
    const score = fightAll(fights, picks, fighters).score;
    const call = async (body, actor, session = randomUUID(), address = 'test', clock = away) => {
        const headers = { ...clock, 'x-real-ip': address, cookie: session && 'absDare=' + session };
        const sent = {};
        const res = { setHeader(key, value) { sent[key] = value; }, status(n) { this.statusCode = n; return this; }, json(data) { return data; } };
        const reply = await withClock(headers, () => handleDare({ method: 'POST', body, headers }, res, actor));
        assert.equal(res.statusCode, 200);
        assert.equal(sent['Cache-Control'], 'private, no-store');
        if (!session) assert.match(sent['Set-Cookie'], /; Path=\/api; HttpOnly; Secure; SameSite=Strict$/);
        if (!body.invite) assert.deepEqual(reply, { success: true, data: {} });
        return reply.data.code;
    };
    const mine = randomUUID();
    const invite = () => call({ invite: true, round: 42, animal }, owner, mine, 'test', local);
    const code = await invite();
    assert.match(code, /^[a-zA-Z0-9]{10}$/);
    const body = { code, round: 42, animal, picks, score: -1 };
    const left = () => withClock(local, () => require('../lib/round-access').state(user, time).left);
    return { call, user, body, mine, invite, score, notices, buckets, tally, left, advance(ms) { time += ms; } };
}

test('a real finish adds three, two add six, then the row stops and payment still ends at five', built, async t => {
    const { call, body, left, user, invite, notices, score, tally } = await setup(t);
    assert.equal(await invite(), body.code);
    assert.equal(left(), 0);
    await call(body, null, null);
    assert.equal(left(), 3);
    assert.deepEqual(user.dare, { friends: 1, day, score });
    assert.equal(notices.size, 1);
    await call({ seen: true, day, friends: 1 }, owner);
    assert.ok([...notices.values()][0].seenAt);
    const five = [...body.picks.slice(0, 5), null, null];
    await call({ ...body, picks: five }, 'second');
    assert.equal(left(), 6);
    await call(body, 'third');
    assert.equal(left(), 6);
    assert.equal(notices.size, 2);
    assert.deepEqual(tally, ['dare_rounds']);
    const { spend } = require('../lib/round-access');
    for (let n = 6; n <= 11; n++) {
        const data = await withClock(local, () => spend(owner, start(n), day, body.picks[0]));
        assert.equal(data.left, 11 - n);
        assert.equal(data.position, n);
    }
    assert.equal((await withClock(local, () => spend(owner, start(12), day, body.picks[0]))).accepted, false);
    assert.equal(await invite(), undefined);
    assert.equal(addRounds(newRounds(), [{ round: 6, start: start(6), picks: body.picks }], day, user.starts).coins, 0);
    assert.equal(allowance(user, 99, dayStart(day), true, true).left, null);
    assert.equal(allowance(null, 1, dayStart(day), true).left, 0);
});

test('same answer on refusal, self, replay, wrong link, invalid or only four picks', built, async t => {
    const { call, body, user, mine, left, buckets, advance } = await setup(t);
    await call(body, owner);
    await call(body, null, mine);
    await call({ ...body, code: 'invalid' });
    await call({ ...body, code: '0000000000' });
    await call({ ...body, round: 7 });
    await call({ ...body, animal: undefined });
    await call({ ...body, picks: [...body.picks.slice(0, 4), null, null, null] });
    await call({ ...body, picks: Array(7).fill(body.picks[0]) });
    assert.equal(left(), 0);
    assert.equal(buckets.size, 0);
    const other = randomUUID();
    await call(body, 'guestAccount', other);
    await call(body, null, other);
    await call(body, 'guestAccount');
    assert.equal(left(), 3);
    assert.equal(user.dare.friends, 1);
    advance(DAY);
    await call(body, 'guestAccount');
    assert.equal(left(), ACCOUNT);
    assert.equal(user.dare.day, day);
});

test('the same friend counts again the next day, for a new round and never twice for the old one', built, async t => {
    const { call, body, user, advance, left } = await setup(t);
    await call(body, 'friend');
    assert.equal(user.dare.friends, 1);
    advance(DAY);
    await call(body, 'friend');
    assert.equal(user.dare.day, day);
    user.starts = { day: day + 1, starts: [1, 2, 3, 4, 43].map(start), animals: { [start(43)]: animal } };
    assert.equal(left(), 0);
    assert.equal(await call({ invite: true, round: 43, animal }, owner, randomUUID(), 'test', local), body.code);
    const picks = answers(engine, await loadFighters(), dealExtra(43, pools, animal)).map(row => row.slug);
    await call({ ...body, round: 43, picks }, 'friend');
    assert.deepEqual([user.dare.day, user.dare.friends, left()], [day + 1, 1, GIFT]);
});

test('two simultaneous finishes count exactly once each, even with a racing third or duplicate', built, async t => {
    const { call, user, body, notices, left } = await setup(t);
    await Promise.all(['one', 'one', 'two', 'three'].map(id => call(body, id)));
    assert.equal(notices.size, FRIENDS);
    assert.equal(user.dare.friends, FRIENDS);
    assert.equal(left(), FRIENDS * GIFT);
});

test('a late finish uses the sender’s midnight and the saved link survives it', built, async t => {
    const { call, user, body, advance, left } = await setup(t);
    assert.equal(withClock(away, () => dayNumber()), day + 1);
    await call(body, 'before');
    assert.equal(user.dare.day, day);
    advance(2000);
    assert.equal(left(), ACCOUNT);
    await call(body, 'after');
    assert.equal(user.dare.day, day + 1);
    assert.equal(user.dare.friends, 1);
    assert.equal(left(), ACCOUNT + GIFT);
});

test('the same private code can carry a finished day or a set across midnight', built, async t => {
    const { call, body, user, advance, notices } = await setup(t);
    const { deal, secretOn } = require('../astro/src/lib/extreme-diff.mjs');
    const { dealSet, setFrom } = require('../astro/src/lib/extreme-sets.mjs');
    const models = await loadFighters();
    const set = 'monkeys';
    user.starts.starts[0] = 'theme-9-' + 'b'.repeat(24);
    const rounds = [
        [{ day }, deal(day, pools)],
        [{ day, set, round: 9 }, dealSet(setFrom(set), 9, { secret: secretOn(day, pools), ordinary: dealExtra(9, pools) })]
    ];
    for (const [match] of rounds) {
        const code = await call({ ...match, invite: true }, owner, randomUUID(), 'test', local);
        assert.equal(code, body.code);
    }
    advance(2000);
    for (const [match, fights] of rounds) {
        const picks = answers(engine, models, fights).map(a => a.slug);
        await call({ ...match, picks, code: body.code });
        assert.equal(user.dare.score, fightAll(fights, picks, models).score);
    }
    assert.equal(user.dare.friends, 2);
    assert.equal(notices.size, 2);
    assert.ok([...notices.values()].every(row => row.gameDay === day + 1 && row.seenAt === null));
});

test('only five from the same connection, hashed and expiring', built, async t => {
    const { call, body, user, buckets } = await setup(t);
    for (let i = 0; i < 6; i++) {
        delete user.dare; // another empty recipient on the same connection
        await call(body, 'visitor' + i);
        assert.equal(Boolean(user.dare), i < 5);
    }
    const [[key, bucket]] = buckets;
    assert.match(key, /^[a-f0-9]{64}$/);
    assert.equal(bucket.count, 5);
    assert.ok(+bucket.expiresAt > Date.now() && +bucket.expiresAt <= Date.now() + 2 * DAY);
    await call(body, 'visitor6', randomUUID(), 'another');
    assert.equal(user.dare.friends, 1);
});

test('no invitation on unlimited accounts, on a guest or before the wall', built, async t => {
    const { invite, user, call } = await setup(t);
    assert.equal(await call({ invite: true, day }), undefined);
    user.vip = { n: 1 };
    assert.equal(await invite(), undefined);
    user.vip = null;
    user.starts.starts.shift();
    assert.equal(await invite(), undefined);
});

test('only a legal extra owns its opener and allowance replays it across devices', built, async t => {
    const { user, body } = await setup(t);
    const { spend } = require('../lib/round-access');
    user.starts = { day, starts: [] };
    const enter = (slug, at = day) => withClock(local, () => spend(owner, start(42), at, body.picks[0], slug));
    assert.equal((await enter(animal)).left, 4);
    assert.equal((await enter(animal)).position, 1);
    assert.equal((await enter('other')).accepted, false);
    assert.equal((await enter(animal, Number.MAX_SAFE_INTEGER)).stale, true);
    assert.equal(user.starts.animals[start(42)], animal);
    assert.equal(user.starts.starts.length, 1);
});

test('a signed-in free wall shows a score, waits, polls only in view and restores Play on reward', async () => {
    const source = fs.readFileSync('astro/src/scripts/dare.js', 'utf8').replace(/^import .+$/gm, '').replace(/^export /gm, '');
    const challenge = () => ({ link: new URL('https://game.test/score/48?s=42-otter'), score: 48, photo: '/otter.webp',
        words: '48', match: { round: 42, animal: 'otter' } });
    for (const native of [true, false]) {
        let now = 0, poll, interval, timers = 0, copied, shared, won, refreshes = 0;
        const requests = [], events = [];
        const fields = { img: {}, button: {}, strong: {}, small: {}, input: {} };
        const row = { hidden: true, querySelector: key => fields[key] };
        const card = { querySelector: () => row, parentElement: { querySelector: () => ({ before(line) { won = line; } }) } };
        const context = {
            DARE: true, FRIENDS, GIFT, dayNumber: () => day, Date: { now: () => now },
            say: require('../astro/src/lib/tongue.mjs').say, measure: name => events.push(name),
            setInterval(fn, ms) { poll = fn; interval = ms; timers += 1; return 1; }, clearInterval(id) { if (id && poll) { poll = null; timers -= 1; } },
            document: { hidden: false, createElement: () => ({ dataset: {}, setAttribute() {} }) },
            IntersectionObserver: class {
                constructor(fn) { this.fn = fn; }
                observe() { this.fn([{ intersectionRatio: .5 }]); }
                disconnect() {}
            },
            navigator: { share: native && (async value => { shared = value; }), clipboard: { writeText: async value => { copied = value; } } },
            async authApi(action, { body }) {
                requests.push({ action, body });
                return { ok: true, body: { data: { code: 'abcde12345' } } };
            }
        };
        const offer = runInNewContext(source + '\nofferDare', context);
        for (const other of [{ guest: true, challenge }, { challenge: false }, { friends: FRIENDS, challenge }]) await offer(other, card, day);
        assert.equal(requests.length, 0);
        const here = { friends: 0, challenge, refresh() { refreshes++; } };
        await offer(here, card, day);
        assert.equal(row.hidden, false);
        assert.equal(fields.strong.textContent, 'Dare a friend to beat your 48');
        assert.equal(fields.small.textContent, 'When they finish it, you get 3 more rounds.');
        assert.equal(fields.img.src, '/otter.webp');
        await fields.button.onclick();
        assert.equal(shared?.url || copied, 'https://game.test/score/48?s=42-otter&f=abcde12345');
        assert.equal(fields.strong.textContent, 'Waiting for your friend');
        assert.equal(fields.small.textContent, (native ? '' : 'Link copied. ') + 'When they finish it, you get 3 more rounds.');
        // The button stays for a second friend, and never leaves two timers behind.
        assert.ok(!row.hidden && !fields.button.hidden && !fields.button.disabled);
        await fields.button.onclick();
        assert.equal(timers, 1);
        assert.deepEqual(events, ['dare_seen', 'dare_send']);
        assert.equal(interval, 20000);
        for (let n = 1; n <= 31; n++) { now = interval * n; context.document.hidden = n === 1; poll(); }
        assert.equal(refreshes, 29);
        assert.equal(poll, null);
        here.won({ day, friends: 1, score: 61 });
        assert.equal(won.textContent, 'Your friend got 61.\nYou have 3 more rounds.');
        assert.equal(requests[1].body.seen, true);
        here.stopDare();
        assert.ok(row.hidden);
    }
});

test('the switch closes both the action and the offer, and score previews discard the code', async () => {
    const path = require.resolve('../lib/dare');
    const localRequire = createRequire(path);
    const context = { module: {}, require: name => name === './allowance.mjs' ? { DARE: false } : localRequire(name) };
    runInNewContext(fs.readFileSync(path, 'utf8'), context);
    const res = { setHeader() {}, status(n) { return { json: () => n }; } };
    assert.equal(await context.module.exports.handleDare({ method: 'POST' }, res), 405);
    const source = fs.readFileSync('astro/src/scripts/dare.js', 'utf8').replace(/^import .+$/gm, '').replace(/^export /gm, '');
    const offer = runInNewContext(source + '\nofferDare', { DARE: false });
    await offer({ challenge() { assert.fail('offer off'); } }, {}, day);
    const preview = linkPreview('<head><link rel="canonical" href="/extreme-diff"></head>', '/score/48',
        new URLSearchParams('s=42-otter&f=abcdefghij'));
    assert.doesNotMatch(preview, /abcdefghij|[?&]f=/);
    assert.equal(User.schema.indexes().some(([index, options]) => index.dareCode && options.sparse && options.unique), true);
    const base = answer({ signupDay: 0 }, null, start(2), dayStart(day), true, false, 'answer');
    assert.equal(base.left, ACCOUNT - 1);
});
