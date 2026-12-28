'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { addGames, makeRow, mergeRows } = require('../lib/game-record.mjs');
const { verify, store } = require('../lib/game-rounds');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { runOf } = require('../astro/src/lib/mystery.mjs');
const { fightersOf } = require('../lib/extreme');
const { compact } = require('../lib/battle-traits');
const { rankAnimals } = require('../lib/animal-metrics');
const Round = require('../lib/models/GameRound');
const device = require('../astro/src/scripts/game-record.mjs');
const fighters = fightersOf(rankAnimals(require('../animal_stats.json')).map(a => ({
    s: a.slug, n: a.name, atk: a.attack, def: a.defense, agi: a.agility, sta: a.stamina,
    int: a.intelligence, spl: a.special ?? a.special_attack, w: a.weight_kg, ...compact(a.name)
})));
const row = (game, v, d = 4, tongue) => makeRow({ game, d, tongue }, v);
const size = { scores: [100, 100, 90, 60, 50] };
const guest = [
    row('mystery', { tries: ['elk', 'emu'], found: true }),
    row('mystery', { tries: ['elk'], found: true }, 5),
    row('rare', { picks: [['Shark', 40, 'Q1'], ['Owl', 45, 'Q2']] }),
    row('rare', { picks: [['Hai', 20, 'Q1']] }, 4, 'de'),
    row('zoom', { got: [0, 0, 20, 10, 100] }),
    row('zoom', { got: [100, 80, 0, 0, 100] }, 5),
    row('common', { boards: [[['Elk'], ['Owl']], [['Elk']], []] }),
    row('common', { boards: [[['Elk']], [['Owl']], [['Fly']]] }, 5),
    row('size', size), row('size', { scores: [100, 100, 100, 100, 100] }, 5),
    row('beat', { yes: 2, slug: 'elk', kg: 300 }),
    row('bracket', { right: 9, champion: true }),
    row('bracket', { right: 6, champion: false }, 5),
    row('lion', { won: true, points: 210 })
];

test('eight games, combined languages, first looks, runs across rounds, overlapping saves and broken rows', () => {
    assert.deepEqual(addGames([]), {});
    const s = addGames([...guest, null, {}, ...guest, row('size', {}), row('zoom', { got: [100] })]);
    assert.equal(Object.keys(s).length, 8);
    assert.deepEqual(addGames(mergeRows(guest.slice(0, 4), guest)), s);
    assert.equal(s.mystery.favorite.name, 'elk');
    assert.deepEqual([s.mystery.rounds, s.mystery.found, s.mystery.first, s.mystery.fewest, s.mystery.average], [2, 2, 1, 1, 1.5]);
    assert.deepEqual([s.rare.rounds, s.rare.average, s.rare.best, s.rare.favorite.times, s.rare.rarest.name], [2, 52.5, 85, 2, 'Owl']);
    assert.deepEqual([s.zoom.rounds, s.zoom.found, s.zoom.first, s.zoom.run, s.zoom.average], [2, 6, 3, 5, 4]);
    assert.deepEqual([s.common.boards, s.common.best, s.common.average, s.common.favorite.times], [6, 2, 1, 3]);
    assert.deepEqual(s.size, { rounds: 2, best: 500, perfect: 5, average: 90 });
    assert.deepEqual(s.beat.heaviest, { name: 'elk', kg: 300 });
    assert.deepEqual(s.bracket, { rounds: 2, right: 15, champions: 1, percent: 50, best: 9, calls: 30 });
    assert.deepEqual(s.lion, { rounds: 1, won: 1, best: 210 });
    assert.equal(addGames([guest[0]]).mystery.average, undefined);
    const visible = addGames(guest.map(r => ({ ...r, own: false })), { publicDay: 5 });
    for (const key of ['lion', 'beat', 'zoom']) assert.equal(visible[key], undefined);
    assert.equal(visible.mystery.favorite.times, 1);
});

test('only the owner sees call totals and runs, directly from the account', async t => {
    const economy = { lifetime: { matchup_call: 90, call_correct: 61 }, call: { best: 8, streak: 5 } };
    const expected = { rounds: 90, right: 61, best: 8, streak: 5 };
    assert.deepEqual(addGames([], { economy }).calls, expected);
    assert.deepEqual(addGames([], { economy: { lifetime: { matchup_call: 1 } } }).calls,
        { rounds: 1, right: 0, best: 0, streak: 0 });
    assert.equal(addGames([], { economy: { call: economy.call } }).calls, undefined);
    assert.equal(addGames([], { economy, publicDay: 5 }).calls, undefined);
    const { read } = require('../lib/game-rounds');
    t.mock.method(Round, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
    const find = t.mock.method(require('../lib/models/User'), 'findById', id => ({
        select(fields) {
            assert.equal(id, 'player');
            assert.equal(fields, 'economy.lifetime.matchup_call economy.lifetime.call_correct economy.call');
            return { lean: async () => ({ economy }) };
        }
    }));
    assert.deepEqual((await read({ _id: 'player' }, true)).calls, expected);
    assert.equal((await read({ _id: 'player' }, false)).calls, undefined);
    assert.equal(find.mock.callCount(), 1);
});

test('old account scores fill holes, without inventing picks, calls, or rounds from a best', () => {
    const economy = { mystery: { days: [[3, 0], [4, 2]] }, rare: { days: [[4, 85]], top: 210, rarest: ['Fox', 99] },
        bracket: { done: [2] }, beat: { done: [1] }, lion: { played: 2, won: 1 } };
    const s = addGames(guest.slice(0, 4), { economy, best: { size: 320 } });
    assert.equal(s.mystery.rounds, 3);
    assert.equal(s.mystery.average, 3.7);
    assert.equal(s.rare.rounds, 2);
    assert.equal(s.rare.best, 210);
    assert.equal(s.rare.rarest.name, 'Fox');
    assert.deepEqual(s.bracket, { rounds: 1 });
    assert.deepEqual(s.size, { rounds: 0, deviceBest: 320 });
    assert.equal(addGames([], { best: { size: 320 }, publicDay: 6 }).size, undefined);
    assert.deepEqual(s.lion, { rounds: 2, won: 1 });
});

test('server replays codes, names, sizes and bracket outcomes and rejects invalid input independently', async () => {
    const typed = ['tabby', 'kingfisher', 'goblin', 'kookaburra', 'honey badger', 'westie', 'tiger'];
    const run = runOf('rw2r6', require('../data/mystery-fighters.json'));
    const items = [
        { game: 'mystery', tries: ['bald-eagle'], found: false },
        { game: 'mystery', code: 'rw2r6-1', tries: [run[1]] },
        { game: 'rare', typed, points: 999 },
        { game: 'rare', code: 'rw2r6', typed: ['cod', null, null, null, null, null, null] },
        { game: 'common', code: 'rw2r6', typed: [['cow'], ['zebra'], ['mammoth']], found: 30 },
        { game: 'bracket', id: 1, picks: '0000', right: 18 },
        { game: 'size', code: '5cz7m', factors: [1, 1, 1, 1, 4], points: 500 },
        { game: 'beat', id: 1, picks: '0'.repeat(20), own: false },
        { game: 'lion', code: '12345-1', won: true, points: 200, own: false },
        { game: 'zoom', code: '7n7fm', got: [100, 100, 0, 0, 0], own: false },
        { game: 'mystery', tries: ['nonexistent', 'bald-eagle'] },
        { game: 'mystery', d: 5, tries: ['honey-badger'] },
        { game: 'rare', typed: ['blorptonk', ...typed.slice(1)] },
        { game: 'rare', code: 'fake', typed },
        { game: 'size', code: '5cz7m', factors: [1, 1, 1, 1, 1], junk: 'x'.repeat(4096) },
        { game: 'common', code: 'rw2r6', typed: [['cow', 'cow'], [], []] },
        { game: 'lion', code: '12345-1', points: -1, won: false },
        { game: 'bracket', id: 1, picks: 'ffff' }
    ];
    const rows = await verify(items.map(item => ({ d: 4, ...item })), 4, fighters);
    assert.deepEqual(rows.map(Boolean), items.map((_, i) => i < 10));
    const s = addGames(rows);
    assert.equal(s.mystery.found, 2);
    assert.ok(s.rare.best <= 700);
    assert.equal(s.common.best, 1);
    assert.equal(s.size.best, 400);
    const second = makeRow({ game: 'size', code: 'rw2r6', d: 4 }, { scores: [100, 100, 100, 100, 100], off: 0 });
    assert.equal(addGames([...rows, second]).size.off, 30);
    const economy = { lion: { played: 4, won: 2, beforeRecord: { played: 3, won: 1 } } };
    assert.deepEqual(addGames(rows, { economy }).lion, { rounds: 4, won: 2, best: 200 });
    assert.equal(s.beat.yes, 20);
    assert.ok(s.bracket.right <= 15);
    assert.ok(rows.slice(7, 10).every(r => r.own));
});

test('400 per game, device imports once and only removes acknowledged rounds, including overlap', async t => {
    const map = new Map([['abs-wrong-size-best', '490'], ['abs-mystery-4', JSON.stringify({ tries: ['bald-eagle'] })], ['abs-mystery-5', JSON.stringify({ tries: ['elk'] })]]);
    const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: k => map.get(k) || null, setItem: (k, v) => map.set(k, v),
        get length() { return map.size; }, key: i => [...map.keys()][i]
    } });
    t.after(() => { if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete globalThis.localStorage; });
    await device.prepareGames();
    assert.equal(device.deviceGames().calls, undefined);
    require('../astro/src/lib/call-streak.mjs').recordCall('A', 'B', true);
    assert.deepEqual(device.deviceGames().calls, { rounds: 1, right: 1, best: 1, streak: 1 });
    for (let i = 0; i <= 400; i++) device.remember({ game: 'size', d: 4, code: 'round' + i }, size);
    assert.equal(device.pending('size').length, 400);
    assert.equal(device.pending('size')[0].answer.code, 'round1');
    assert.equal(device.deviceGames().mystery.rounds, 1);
    assert.equal(device.deviceGames().size.deviceBest, 490);
    const user = { id: 'a' };
    await device.syncGames(user, async () => ({ ok: false }));
    assert.equal(device.pending('size', 'b').length, 0);
    const received = new Set(['round1']);
    const ask = async (name, { body: { rounds, best } }) => {
        if (received.size === 1) assert.deepEqual(best, { size: 490 });
        assert.equal(name, 'game-record');
        assert.ok(rounds.every(r => r.game !== 'calls'));
        assert.ok(rounds.length <= 60);
        rounds.forEach(r => received.add(r.code || r.game));
        return { ok: true, body: { data: { kept: rounds.map((_, i) => i), refused: [] } } };
    };
    assert.ok(await device.syncGames(user, ask));
    assert.equal(received.size, 401);
    assert.deepEqual(device.pending('mystery', 'a'), []);
    assert.deepEqual(device.pending('size', 'a'), []);
});

test('slots survive a concurrent last insert, repeated attempts and another account', async t => {
    const prior = [];
    t.mock.method(Round, 'find', ({ u }) => ({ lean: () => prior.filter(r => r.u === u) }));
    let race = false;
    t.mock.method(Round, 'insertMany', async docs => {
        if (race) {
            race = false;
            prior.push({ ...docs[0], key: 'other' });
            throw Object.assign(new Error('duplicate'), { code: 11000 });
        }
        prior.push(...docs);
    });
    const rows = Array.from({ length: 60 }, (_, i) => makeRow({ game: 'size', d: 4, code: 'round' + i }, size));
    const now = dayStart(4);
    await store('a', rows.slice(0, 59), now);
    race = true;
    const kept = await store('a', rows, now);
    assert.equal(kept.has('size:cround59'), false);
    assert.equal(prior.length, 60);
    await store('b', rows.slice(-1), now);
    assert.equal(prior.length, 61);
    assert.ok(Round.schema.indexes().some(([fields, opts]) => opts.unique && Object.keys(fields).join() === 'u,game,key'));
});

test('an upload cannot select a different account', async t => {
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    const path = require.resolve('../lib/mongodb');
    require.cache[path] = { id: path, filename: path, loaded: true, exports: { connectToDatabase: async () => {} } };
    t.after(() => { delete require.cache[path]; });
    const handler = require('../api/auth');
    const userId = String(new (require('mongoose').Types.ObjectId)());
    const authorization = 'Bearer ' + require('../lib/auth').signToken({ userId, username: 'TestFrog' }, { expiresIn: 60 });
    const res = { setHeader() {}, getHeader() {}, status(code) { this.code = code; return this; }, json() {} };
    await handler({ method: 'POST', headers: { authorization }, query: { action: 'game-record', username: 'other' }, body: { rounds: [{}] } }, res);
    assert.equal(res.code, 400);
});
