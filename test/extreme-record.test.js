'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { addUp, rowKey } = require('../lib/extreme-record.mjs');
const { fightersOf, replayRow } = require('../lib/extreme');
const { BATCH, PER_DAY, readRecord, store, summarize, verify } = require('../lib/extreme-rounds');
const Round = require('../lib/models/ExtremeRound');
const RewardClaim = require('../lib/models/RewardClaim');
const User = require('../lib/models/User');
const device = require('../astro/src/scripts/extreme-record.js');
const { stored } = require('../astro/src/scripts/round-store.js');
const { compact } = require('../lib/battle-traits');
const { rankAnimals } = require('../lib/animal-metrics');
const animals = rankAnimals(require('../animal_stats.json')).map(a => ({
    s: a.slug, n: a.name, atk: a.attack, def: a.defense, agi: a.agility, sta: a.stamina,
    int: a.intelligence, spl: a.special ?? a.special_attack, w: a.weight_kg, ...compact(a.name)
}));
const fighters = fightersOf(animals);
const p = ['lion', 'tiger', 'orca', 'cheetah', 'leopard', 'blue-whale', 'elk'];
const row = { d: 5, r: null, p, o: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], g: 'ehmlndx', h: [2, 25, 50, 80, 95, 0, 3], s: 248 };
const extra = { ...row, r: 48211, g: 'xxexxxa', p: [...p.slice(0, 6), null], h: [1, 1, 2, 5, 4, 3, 100], s: 98 };

test('a second device can recover the owner’s PANIC! turns, a visitor never can, even after midnight', async t => {
    const { dayStart } = require('../astro/src/lib/extreme-diff.mjs');
    const user = { _id: 'player' };
    const daily = { ...row, z: 1 };
    t.mock.method(Round, 'find', () => ({ sort: () => ({ lean: async () => [daily] }) }));
    t.mock.method(RewardClaim, 'find', () => ({ lean: async () => [] }));
    const own = await readRecord(user, true, dayStart(5));
    assert.deepEqual(own.today, { d: 5, z: 1 });
    assert.deepEqual(own.kept, {});
    const visitor = await readRecord(user, false, dayStart(5));
    assert.equal(visitor.today, undefined);
    assert.deepEqual(visitor.opponents, []);
    assert.deepEqual(visitor.animals, []);
    for (const own of [true, false]) {
        const after = await readRecord(user, own, dayStart(6));
        assert.equal(after.today, undefined);
        assert.ok(after.opponents.length);
        assert.deepEqual(after.kept, {});
    }
    daily.z = '1';
    const invalid = await readRecord(user, true, dayStart(5));
    assert.equal(invalid.today, undefined);
    assert.deepEqual(invalid.kept, { lion: [2, 5] });
});

test('all eight grades, losses and skips, closest tie in input order and legacy overlap', () => {
    assert.equal(rowKey(row), 'D5');
    assert.equal(rowKey(extra), 'E5-48211');
    assert.equal(rowKey({ d: 0, r: 0 }), 'E0-0');
    const save = { days: [[3, 100, 'exxxxxx'], [5, 248, row.g]], wins: { lion: 2, orca: 1, tiger: 1, cheetah: 1, leopard: 1 }, top: 248 };
    const stats = addUp([row, extra, row], save);
    assert.deepEqual(stats.grades, { extreme: 3, high: 1, mid: 1, low: 1, no: 1, draw: 1, loss: 12, none: 1 });
    assert.deepEqual([stats.rounds, stats.daily, stats.extra, stats.fights, stats.won], [3, 2, 1, 21, 7]);
    assert.deepEqual([stats.points, stats.average, stats.since], [446, 149, 3]);
    assert.deepEqual(stats.top, { score: 248, d: 5, r: null });
    assert.deepEqual(stats.closest, { you: 'lion', them: 'a', arena: 'land', hp: 2, d: 5, r: null });
    assert.deepEqual(addUp([extra, row]).closest, { you: 'orca', them: 'c', arena: 'water', hp: 2, d: 5, r: 48211 });
    assert.deepEqual(stats.animals[0], ['lion', 3, 2]);
    assert.deepEqual(stats.animals[1], ['orca', 2, 2]);
    assert.deepEqual(stats.animals.at(-1), ['elk', 1, 0]);
    assert.deepEqual(stats.opponents[0], ['c', 2, 2]);
    assert.equal(stats.animals.reduce((n, entry) => n + entry[2], 0), stats.won);
    const older = addUp([], save);
    assert.deepEqual(older.animals[0], ['lion', 2, 2]);
    assert.equal(older.rounds, 2);
    assert.equal(older.closest, null);
    assert.deepEqual(addUp([], { top: 404 }).top, { score: 404, d: null, r: null });
    assert.equal(addUp([]).since, null);
    assert.equal(addUp([]).average, 0);
    const account = { extreme: { ...save, game: { day: 5, picks: p } } };
    assert.deepEqual(summarize([row], account, false, 5).animals, [['lion', 1, 1]]);
    assert.equal(summarize([row], account, false, 5).closest, null);
    assert.deepEqual(summarize([row], account, false, 6), addUp([row], save));
});

const picks = ['african-lion', 'bengal-tiger', ...p.slice(2)];
const daily = { d: 5, r: null, p: picks };
const more = { d: 5, r: 48211, p: picks };
test('a daily and extra carry PANIC! through pay, retry and replay, without changing a grade or score', async t => {
    const { checkGames, checkRounds } = require('../lib/extreme');
    const { dayStart, deal, dealExtra, answers } = require('../astro/src/lib/extreme-diff.mjs');
    const { DAILY } = require('../lib/daily-run.mjs');
    const { keepRound, roundsFor, savedGame, unsaved } = require('../astro/src/lib/extreme-diff-day.mjs');
    const engine = require('../js/battle-engine.js');
    const pools = require('../data/extreme-diff-fighters.json');
    const choose = fights => answers(engine, fighters, fights).map(one => one.slug);
    const p = choose(deal(5, pools)), other = choose(dealExtra(48211, pools));
    const map = new Map([['abs-extreme-diff-5', JSON.stringify({ picks: p, z: 65 })]]);
    storage(t, map);
    t.mock.method(require('node:fs/promises'), 'readFile', async () => JSON.stringify(animals));
    const here = savedGame(5);
    const games = unsaved(null, 5);
    assert.deepEqual(games, [{ day: 5, picks: p, z: 65 }]);
    assert.deepEqual(DAILY.extreme.send({ ...here, day: 5 }), games[0]);
    keepRound({ round: 48211, picks: other, z: 2, score: 1 });
    const waiting = roundsFor({ extra: { left: 1 } });
    assert.deepEqual(waiting, [{ round: 48211, picks: other, z: 2 }]);
    const [game] = await checkGames(games, dayStart(5));
    const [extra] = await checkRounds(waiting);
    assert.equal(game.z, 65);
    assert.equal(extra.z, 2);
    const rows = [{ ...daily, p, z: 65 }, { ...more, p: other, z: 2 }];
    const accepted = verify(rows, [[5, game.score]], fighters, 5).rows;
    for (const sent of rows) {
        const actual = accepted.get(rowKey(sent));
        const original = replayRow({ ...sent, z: 0 }, fighters);
        assert.deepEqual(actual, { ...original, z: sent.z });
        assert.equal(new Round(actual).toObject().z, sent.z);
        assert.equal(addUp([actual]).grades.extreme, 7);
        assert.deepEqual(Object.keys(addUp([actual]).kept), sent.p.filter((_, i) => !(sent.z & 1 << i)));
    }
    for (const bad of [-1, 1.5, '65', 128, false, 0, null]) {
        assert.equal((await checkGames([{ ...games[0], z: bad }], dayStart(5)))[0].z, undefined);
        assert.equal((await checkRounds([{ ...waiting[0], z: bad }]))[0].z, undefined);
        assert.equal(new Round({ z: bad }).toObject().z, undefined);
        assert.ok(!Object.hasOwn(replayRow({ ...rows[0], z: bad }, fighters), 'z'));
    }
    await device.importOnce(() => animals, 5);
    const guest = device.deviceRecord();
    assert.deepEqual(guest.kept, addUp([...accepted.values()]).kept);
    let remote;
    await device.syncRecord(async (action, { body }) => {
        assert.equal(action, 'record');
        assert.deepEqual(body.rounds, rows);
        const { rows: verified } = verify(body.rounds, [[5, game.score]], fighters, 5);
        remote = [...verified.values()];
        return { ok: true, body: { data: { kept: [...verified.keys()], refused: [] } } };
    });
    assert.deepEqual(device.deviceRecord().kept, {});
    assert.deepEqual(summarize(remote, {}, true, 5).kept, guest.kept);
    assert.deepEqual(summarize([remote[0]], {}, false, 5).kept, {});
    assert.deepEqual(summarize([remote[0]], {}, false, 5).opponents, []);
    assert.deepEqual(summarize(remote, {}, false, 6).kept, guest.kept);
});

test('server fights picks again, checks the saved day and the 60-day window', () => {
    const actual = replayRow(daily, fighters);
    assert.ok(actual);
    assert.equal(actual.x, actual.g.split('e').length - 1);
    const days = [[5, actual.s, actual.g]];
    const forged = { ...daily, x: 88, s: -9, o: [], g: 'eeeeeee', h: [] };
    assert.deepEqual(verify([forged], days, fighters, 80).rows.get('D5'), actual);
    assert.deepEqual([...verify([daily], [], fighters, 5).refused], ['D5']);
    assert.equal(verify([daily], [[5, actual.s + 1]], fighters, 5).rows.size, 0);
    const bad = [0, 4, 65].map(d => ({ ...more, d }));
    const checked = verify([more, ...bad, { ...more, r: 100000 }, { ...more, r: 1, p: [...p.slice(0, 3), null, null, null, null] }], [], fighters, 64);
    assert.deepEqual([...checked.rows.keys()], ['E5-48211']);
    assert.equal(checked.refused.size, 5);
    assert.equal(replayRow({ ...daily, p: Array(7).fill('lion') }, fighters), null);
});

test('the 300th extra fits and can be retried, even when concurrent inserts race', async t => {
    const u = new (require('mongoose').Types.ObjectId)();
    const prior = Array.from({ length: PER_DAY - 1 }, (_, i) => ({ _id: u + ':E5-' + i, d: 5, slot: i + 1 }));
    t.mock.method(Round, 'find', () => ({ lean: () => prior }));
    let calls = 0;
    t.mock.method(Round, 'bulkWrite', async ops => {
        assert.equal(ops.length, 1);
        const { filter, update, upsert } = ops[0].updateOne;
        assert.ok(upsert);
        assert.deepEqual(Object.keys(update), ['$setOnInsert']);
        assert.equal(update.$setOnInsert.slot, 300);
        prior.push({ ...filter, ...update.$setOnInsert });
        calls++;
        throw Object.assign(new Error('concurrent insert'), { code: 11000 });
    });
    const rows = new Map([['E5-48211', extra], ['E5-999', { ...extra, r: 999 }]]);
    const result = { kept: ['E5-48211'], refused: ['E5-999'] };
    assert.deepEqual(await store(u, rows, new Set()), result);
    assert.deepEqual(await store(u, rows, new Set()), result);
    assert.equal(calls, 1);
});

test('the endpoint rejects anonymous writes, oversized batches, floods and a deleted account', async t => {
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    const path = require.resolve('../lib/mongodb');
    require.cache[path] = { id: path, filename: path, loaded: true, exports: { connectToDatabase: async () => {} } };
    t.after(() => { delete require.cache[path]; });
    let allowed = true;
    t.mock.method(require('../lib/distributed-rate-limit'), 'consumeRateLimit', async () => ({ allowed }));
    t.mock.method(User, 'findById', () => ({ select: () => ({ lean: () => null }) }));
    const handler = require('../api/auth');
    const { signToken } = require('../lib/auth');
    const userId = String(new (require('mongoose').Types.ObjectId)());
    const authorization = 'Bearer ' + signToken({ userId, username: 'TestFrog' }, { expiresIn: 60 });
    let answer;
    async function ask(rounds, signed = true, username) {
        const res = { setHeader() {}, getHeader() {}, status(code) { this.code = code; return this; }, json(body) { answer = body.data; } };
        await handler({ method: rounds ? 'POST' : 'GET', headers: signed ? { authorization } : {}, query: { action: 'record', username }, body: { rounds } }, res);
        return res.code;
    }
    assert.equal(await ask([daily], false), 401);
    assert.equal(await ask(Array(BATCH + 1).fill(daily)), 400);
    assert.equal(await ask(Array(60).fill(daily)), 404);
    assert.equal(await ask(), 404);
    t.mock.method(User, 'findOne', ({ username }) => ({ select: () => ({ lean: () => username.test('TestFrog') ? { _id: userId } : null }) }));
    t.mock.method(Round, 'find', () => ({ sort: () => ({ lean: () => [extra] }) }));
    let receipts = [{ sourceId: '5:48211' }];
    t.mock.method(RewardClaim, 'find', () => ({ lean: () => receipts }));
    assert.equal(await ask(null, false, 'Test(Frog)'), 404);
    assert.equal(await ask(null, false, ' testfrog '), 200);
    assert.deepEqual(answer, { ...addUp([extra]), week: null });
    // Two paid rounds from before their fights were kept: both count, and the one above isn't counted twice.
    receipts = [...receipts, { sourceId: '5:7' }, { sourceId: '4:8' }];
    assert.equal(await ask(null, false, ' testfrog '), 200);
    assert.deepEqual(answer, { ...addUp([extra], { early: { rounds: 2, extreme: 0 } }), week: null });
    assert.equal(answer.rounds, 3);
    allowed = false;
    assert.equal(await ask([daily]), 429);
});

test('weekly extreme diffs count days 6 through 12 and ties share a place', async t => {
    const { FIRST, weekEnd } = require('../astro/src/lib/week.mjs');
    const rows = [5, 6, 12, 13].map(d => ({ ...row, d, x: 1 }));
    rows.push({ ...extra, d: 7, x: 7 }); // Lifetime stats only, even on a changed record request.
    t.mock.method(Round, 'find', () => ({ sort: () => ({ lean: () => rows }) }));
    t.mock.method(RewardClaim, 'find', () => ({ lean: () => [] }));
    let calls = 0;
    t.mock.method(Round, 'aggregate', pipeline => {
        calls++;
        assert.deepEqual(pipeline[0], { $match: { r: null, d: { $gte: 6, $lt: 13 }, x: { $gt: 0 } } });
        assert.deepEqual(pipeline[1], { $group: { _id: '$u', total: { $sum: '$x' } } });
        assert.deepEqual(pipeline[2], { $match: { total: { $gt: 2 } } });
        assert.deepEqual(pipeline[3], { $count: 'accounts' });
        return [{ accounts: [6, 4, 2, 2, 1].filter(n => n > pipeline[2].$match.total.$gt).length }];
    });
    const read = async now => (await readRecord({ _id: 'player' }, true, now)).week;
    assert.equal(await read(FIRST - 1), null);
    assert.deepEqual(await read(weekEnd(1) - 1), { extreme: 2, place: 3 });
    assert.equal(await read(weekEnd(2)), null);
    assert.equal(calls, 1);
    assert.ok(Round.schema.indexes().some(([keys]) => Object.keys(keys).join() === 'd,x,u'));
});

test('result line shows one, many, a pending total or nothing', () => {
    const { recordLine } = require('../astro/src/lib/record-line.mjs');
    assert.equal(recordLine(0, 17), '');
    assert.equal(recordLine(1), '1 extreme diff');
    assert.equal(recordLine(2), '2 extreme diffs');
    assert.equal(recordLine(1, 1), '1 extreme diff, 1 in all');
    assert.equal(recordLine(2, 17), '2 extreme diffs, 17 in all');
});

function storage(t, map) {
    const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() {
        if (!map) throw new Error('blocked');
        return { length: map.size, key: i => [...map.keys()][i], getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
    } });
    t.after(() => { if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete globalThis.localStorage; });
}

test('the animals that come with a guest are the ones a new account really takes over, the closest and newest first', t => {
    const { deal, dealExtra, answers } = require('../astro/src/lib/extreme-diff.mjs');
    const { KEPT_DAYS } = require('../lib/extreme-pay.mjs');
    const days = require('../astro/src/lib/extreme-diff-day.mjs');
    const { has, rimOf, ...keep } = require('../astro/src/lib/win-keep.mjs');
    const engine = require('../js/battle-engine.js');
    const pools = require('../data/extreme-diff-fighters.json');
    const source = require('node:fs').readFileSync('astro/src/scripts/extreme-keeps.js', 'utf8').replace(/^import .+$/gm, '').replaceAll('export function', 'function');
    const load = more => require('node:vm').runInNewContext(source + '\ncomeAlong', { ...keep, has, rimOf, KEPT_DAYS, unsaved: days.unsaved, addUp, stored, ...more });
    const comeAlong = today => JSON.parse(JSON.stringify(load()(today)));
    const today = 100;
    // Seven of the closest answers, all but the ones left out of this round.
    const fought = (d, r, left = []) => {
        const p = answers(engine, fighters, r === null ? deal(d, pools) : dealExtra(r, pools)).map(({ slug }) => slug);
        return replayRow({ d, r, p: p.map((slug, i) => left.includes(i) ? null : slug) }, fighters);
    };
    const taken = [fought(today, null), fought(today - 59, null), fought(today, 17), fought(today - 59, 18), { ...fought(today - 1, 19), z: 5 }];
    const refused = [fought(today - 60, null), fought(today - 1, null), fought(today - 2, null), fought(today - 60, 20)];
    const rows = [...taken, ...refused].sort((a, b) => a.d - b.d);
    const map = new Map([['abs-rounds', JSON.stringify(rows)]]);
    for (const { d, p } of rows.filter(row => row.r === null && row.d !== today - 2)) {
        map.set('abs-extreme-diff-' + d, JSON.stringify({ picks: p, startedAt: null, ...(d === today - 1 && { saved: true }) })); // that day is on another account
    }
    storage(t, map);
    // What an account made now gets: first the scores that wait, then the fights, checked by the server.
    const save = days.unsaved(null, today).map(({ day, picks }) => [day, replayRow({ d: day, r: null, p: picks }, fighters).s]);
    assert.deepEqual(save.map(([day]) => day), [today - 59, today]);
    const { rows: kept, refused: no } = verify(rows.map(({ d, r, p, z }) => ({ d, r, p, z })), save, fighters, today);
    assert.deepEqual([...no].sort(), refused.map(rowKey).sort());
    const account = addUp([...kept.values()]).kept;
    const mine = comeAlong(today);
    assert.ok(mine.length > 15 && mine.length < Object.keys(addUp(rows).kept).length);
    assert.deepEqual(mine.map(({ slug }) => slug).sort(), Object.keys(account).sort());
    for (const [i, { slug, rim }] of mine.entries()) {
        assert.equal(rim, rimOf(account[slug][0]));
        const [hp, day] = account[slug], [before, earlier] = account[mine[i - 1]?.slug] || [0, 0];
        assert.ok(hp > before || (hp === before && day <= earlier), `${slug} stands in the right place`);
    }
    // Of two that are as close on the same day, the one from the later round.
    const same = (r, slug) => ({ d: today, r, p: [slug, ...Array(6).fill('elk')], o: Array(7).fill('fox'), g: 'exxxxxx', h: [1, 9, 9, 9, 9, 9, 9], s: 99 });
    map.set('abs-rounds', JSON.stringify([same(1, 'leopard'), same(2, 'jaguar')]));
    assert.deepEqual(comeAlong(today), [{ slug: 'jaguar', rim: 'gold' }, { slug: 'leopard', rim: 'gold' }]);
    map.delete('abs-rounds');
    assert.deepEqual(comeAlong(today), []);
    assert.equal(load({ WIN_KEEP: false })(today).length, 0);
});

test('import once after idle, retry after failure and remove only answered keys', async t => {
    const map = new Map([['abs-extreme-diff-5', JSON.stringify({ picks, saved: true, score: -5 })],
        ['abs-extreme-rounds', JSON.stringify({ wait: [{ round: more.r, picks }] })]]);
    storage(t, map);
    const importing = device.importOnce(() => animals, 6);
    map.delete('abs-extreme-rounds');
    await importing;
    const dated = { ...more, d: 6 };
    const expected = [daily, dated].map(sent => replayRow(sent, fighters));
    assert.deepEqual(JSON.parse(map.get('abs-rounds')), expected);
    assert.deepEqual(device.deviceRecord(), addUp(expected));
    let request;
    await device.syncRecord(async (action, { body }) => {
        request = [action, body.rounds];
        return { ok: false };
    });
    assert.deepEqual(request, ['record', [daily, dated]]);
    assert.equal(device.deviceRecord().rounds, 2);
    await device.syncRecord(async () => ({ ok: true, body: { data: { kept: ['D5'], refused: ['E6-48211'] } } }));
    await device.importOnce(() => animals, 5);
    assert.equal(device.deviceRecord().rounds, 0);
});

const game = { practice: true, day: 4711, picks: p, rounds: row.o.map(slug => ({ slug })), results: p.map(() => ({ hp: 5, points: 95, grade: 'extreme' })) };
test('a slow payment never sends the next game before its own payment', async t => {
    storage(t, new Map());
    device.remember(game, 5);
    const first = device.pendingKeys();
    device.remember({ ...game, day: 4712 }, 5);
    let keys;
    await device.syncRecord(async (_, { body }) => {
        keys = body.rounds.map(rowKey);
        return { ok: true, body: { data: { kept: keys, refused: [] } } };
    }, first);
    assert.deepEqual(keys, ['E5-4711']);
    assert.equal(device.deviceRecord().top.r, 4712);
});

test('keep the newest 600, skip warm-ups and themes, send in batches of 60', async t => {
    const map = new Map([['abs-rounds', JSON.stringify(Array.from({ length: 600 }, (_, r) => ({ ...extra, r })))]]);
    storage(t, map);
    device.remember({ ...game, warm: true }, 6);
    device.remember({ ...game, themed: true }, 6);
    assert.equal(JSON.parse(map.get('abs-rounds')).at(-1).r, 599);
    device.remember(game, 6);
    const rows = JSON.parse(map.get('abs-rounds'));
    assert.equal(rows.at(-1).x, 7);
    assert.deepEqual([rows.length, rows[0].r, rows.at(-1).r], [600, 1, 4711]);
    const sizes = [];
    await device.syncRecord(async (_, { body: { rounds } }) => {
        sizes.push(rounds.length);
        return { ok: true, body: { data: { kept: rounds.map(rowKey), refused: [] } } };
    });
    assert.deepEqual(sizes, Array(10).fill(60));
    assert.equal(device.deviceRecord().rounds, 0);
});

test('blocked storage leaves a playable session', async t => {
    storage(t);
    device.remember(game, 5);
    await device.importOnce(() => animals, 5);
    assert.equal(device.deviceRecord().rounds, 1);
    assert.deepEqual(stored(), [], 'a new account finds nothing of it after the page has loaded again');
});

test('extra rounds from before their fights were kept count as rounds, and nothing else is made up', () => {
    const plain = addUp([]);
    const older = addUp([], { top: 183, early: { rounds: 8, extreme: 0 } });
    assert.deepEqual([older.rounds, older.extra, older.daily, older.fights, older.average, older.top.score], [8, 8, 0, 0, 0, 183]);
    assert.deepEqual(older.grades, plain.grades);
    assert.equal(plain.early, undefined);
    const known = addUp([], { early: { rounds: 8, extreme: 2 } });
    assert.deepEqual([known.grades.extreme, known.fights, known.won, known.closest], [2, 2, 2, null]);
});

test('a note on a record has a reason and names nobody', () => {
    for (const [account, { extreme, note, ...rest }] of Object.entries(require('../data/record-notes.json'))) {
        assert.match(account, /^[0-9a-f]{24}$/);
        assert.ok(Number.isSafeInteger(extreme) && extreme > 0);
        assert.ok(note.length > 40);
        assert.deepEqual(rest, {});
    }
});
