'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { weekEnd } = require('../astro/src/lib/week.mjs');
const { dayNumber, dealExtra, answers, guestExtra, totalOf, squares, MAX_SCORE } = require('../astro/src/lib/extreme-diff.mjs');
const { closeWins } = require('../astro/src/lib/own-round.mjs');
const { compact } = require('../lib/battle-traits');
const { rankAnimals } = require('../lib/animal-metrics');
const { addRounds, newRounds, EXTRA } = require('../lib/extreme-pay.mjs');
const { verify } = require('../lib/extreme-rounds');
const { checkRounds, loadFighters } = require('../lib/extreme');
const { first, current, pick, feature, permits, badge } = require('../lib/week-winner');
const { standings } = require('../lib/week-standings');
const User = require('../lib/models/User');
const Winner = require('../lib/models/WeekWinner');
const Notice = require('../lib/models/Notice');
const engine = require('../js/battle-engine');
const pools = require('../data/extreme-diff-fighters.json');
const now = weekEnd(1);
const actor = { _id: '1', username: 'GoldTeam', profileAnimal: 'Honey Badger', xp: 1240 };
const lean = value => ({ lean: async () => value });
const animals = rankAnimals(require('../animal_stats.json')).map(a => ({
    s: a.slug, n: a.name, atk: a.attack, def: a.defense, agi: a.agility, sta: a.stamina,
    int: a.intelligence, spl: a.special ?? a.special_attack, w: a.weight_kg, ...compact(a.name)
}));

test.before(async t => {
    t.mock.method(require('node:fs/promises'), 'readFile', async () => JSON.stringify(animals));
    await loadFighters();
});

test('the finished board orders ties by time then account and skips hidden and muted names', async t => {
    t.mock.method(User, 'aggregate', async pipeline => {
        assert.deepEqual(pipeline.at(-1).$sort, { 'score.xp': -1, 'score.at': 1, _id: 1 });
        assert.deepEqual(pipeline[0].$match.$or, [{ 'week.n': 1 }, { 'previousWeek.n': 1 }]);
        return [{ ...actor, requiresUsernameChange: true }, { ...actor, mutedUntil: new Date(now + 1) },
            actor, { ...actor, _id: '2' }].map(user => ({ ...user, score: { xp: 1240 } }));
    });
    const board = await standings(1);
    assert.equal(first(board, now), board[2]);
    assert.equal(first(board, now + 1), board[1]);
    assert.equal(first(board.slice(0, 2), now), undefined);
    assert.equal(first([{ ...actor, xp: 0 }], now), undefined);
    assert.equal(await current(now - 1), null);
    t.mock.method(Winner, 'findById', () => lean(null));
    User.aggregate.mock.mockImplementation(async () => []);
    assert.equal(await current(now), null);
});

test('one notice, a profile stand-in and one atomic pick by the winner alone', async t => {
    let row = null;
    t.mock.method(User, 'aggregate', async () => [{ ...actor, score: { xp: actor.xp } }]);
    t.mock.method(User, 'exists', async () => true);
    t.mock.method(User, 'findById', () => ({ select: () => lean(actor) }));
    t.mock.method(Winner, 'findById', () => lean(row));
    t.mock.method(Winner, 'updateOne', async ({ _id }, update) => {
        if (row) return { upsertedCount: 0 };
        row = { _id, ...update.$setOnInsert };
        return { upsertedCount: 1 };
    });
    t.mock.method(Winner, 'findOneAndUpdate', (filter, update) => {
        assert.deepEqual(filter, { _id: 1, user: '1', by: { $ne: 'winner' } });
        if (row.by === 'winner') return lean(null);
        row = { ...row, ...update.$set };
        return lean(row);
    });
    const notices = t.mock.method(Notice, 'updateOne', async () => {});
    await Promise.all([current(now), current(now)]);
    assert.equal(notices.mock.callCount(), 1);
    assert.equal(notices.mock.calls[0].arguments[1].$setOnInsert.href, '/community#players');
    assert.equal(row.animal, 'honey-badger');
    assert.equal(row.by, 'profile');
    const mine = await feature(row, '1', now);
    assert.ok(mine.allowed.includes('honey-badger'));
    assert.equal((await feature(row, '2', now)).allowed, undefined);
    const { rankedName } = require('../astro/src/scripts/player-link.js');
    assert.deepEqual(badge(row, actor), { wonLastWeek: true });
    assert.match(rankedName(mine.player, 'GoldTeam'), /medal-1-96.webp" alt="Won last week"/);
    assert.equal(rankedName(badge(row, { ...actor, requiresUsernameChange: true }), 'Player'), 'Player');
    assert.equal(await feature(row, '1', weekEnd(2)), null);
    const models = await loadFighters();
    const excluded = pools.land.find(slug => !mine.allowed.includes(slug));
    assert.ok(closeWins(engine, models, { slug: excluded, arena: 'land' }) < 3);
    assert.equal(await pick(actor, 1, excluded, now), null);
    assert.equal(await pick(actor, 1, 'no-such-animal', now), null);
    assert.equal(await pick({ ...actor, _id: '2' }, 1, 'honey-badger', now), null);
    assert.equal(await pick(actor, 1, 'honey-badger', weekEnd(2)), null);
    const [one, two] = mine.allowed.filter(slug => slug !== row.animal);
    const results = await Promise.all([pick(actor, 1, one, now), pick(actor, 1, two, now)]);
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal(row.by, 'winner');
    assert.equal(row.profile, 'honey-badger');
    assert.equal(await pick(actor, 1, two, now), null);
    assert.equal((await feature({ ...row, user: null }, '1', now)).player, null);
});

test('the first fight is on land even if it moves from water, with the other fights in order', () => {
    const animal = pools.land.find(slug => pools.water.includes(slug)) || 'honey-badger';
    const pool = { ...pools, water: [animal, ...pools.water.filter(s => s !== animal)] };
    let water = false;
    for (let round = 0; round < 200; round++) {
        const before = dealExtra(round, pool);
        water ||= before.some(foe => foe.slug === animal && foe.arena === 'water');
        const after = dealExtra(round, pool, animal);
        assert.deepEqual(after[0], { slug: animal, arena: 'land' });
        assert.equal(new Set(after.map(foe => foe.slug)).size, 7);
        assert.deepEqual(after.slice(1), before.filter(foe => foe.slug !== animal).slice(-6));
    }
    assert.ok(water);
});

test('payment and records replay the same seven across rollover and reject unrelated choices', async t => {
    const animal = 'honey-badger', round = 42;
    const d = 19; // Sunday of week two, even when the world table is still open on Monday.
    const start = 'extra-42-' + 'a'.repeat(24);
    const models = await loadFighters();
    const fights = dealExtra(round, pools, animal);
    const picks = answers(engine, models, fights).map(a => a.slug);
    const previous = { day: d, starts: [start], answers: { [start]: picks[0] } };
    const starts = { day: d + 1, starts: [], previous };
    const request = { round, picks, start, animal };
    t.mock.method(Winner, 'find', () => lean([{ _id: 1, animal, profile: 'earlier' }, { _id: 2, animal: 'later' }]));
    const checked = await checkRounds([request], starts);
    assert.equal(checked[0].startedDay, d);
    const allowed = await permits([d, d + 1]);
    assert.ok(allowed(d, 'earlier') && allowed(d + 1, animal));
    assert.ok(!allowed(d, 'later') && !allowed(d + 8, animal));
    const record = { d, r: round, p: picks, animal };
    const result = verify([record], [], models, d + 1, allowed);
    const row = [...result.rows.values()][0];
    assert.deepEqual(row.o, fights.map(a => a.slug));
    assert.equal(row.s, checked[0].score);
    assert.equal(verify([{ ...record, animal: 'later' }], [], models, d + 1, allowed).refused.size, 1);
    for (const bad of ['later', 'unknown', null, 5, {}]) assert.deepEqual(await checkRounds([{ ...request, animal: bad }], starts), []);
    assert.deepEqual(await checkRounds([request], null), []);
    const pay = addRounds(newRounds(), checked, d, previous);
    assert.deepEqual([pay.coins, pay.xp], [EXTRA.coins, EXTRA.xp]);
    const ordinary = answers(engine, models, dealExtra(round, pools)).map(a => a.slug);
    assert.equal((await checkRounds([{ round, picks: ordinary }])).length, 1);
});

test('the device uses only a known first pick, keeps it for signup and sends the same seven to a friend', t => {
    const { readFileSync } = require('node:fs');
    const { runInNewContext } = require('node:vm');
    const { keepRound, keptRounds } = require('../astro/src/lib/extreme-diff-day.mjs');
    let saved;
    const storage = { getItem: () => saved, setItem(key, value) { saved = value; } };
    const old = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
    t.after(() => Object.defineProperty(globalThis, 'localStorage', { value: old, configurable: true }));
    const code = readFileSync('astro/src/scripts/extreme-diff-finish.js', 'utf8')
        .replace(/^import .*;$/gm, '').replace(/^export \{.*$/gm, '').replace(/^export /gm, '');
    const window = {};
    const { weeklyFight, shareText } = runInNewContext(code + '\n({ weeklyFight, shareText })',
        { window, keptRounds, totalOf, squares, MAX_SCORE, URL, location: { origin: 'https://example.invalid' }, say: line => line, Date });
    t.mock.method(Date, 'now', () => now);
    const d = dayNumber(now);
    assert.equal(weeklyFight(d, pools.land), null);
    const animal = 'honey-badger';
    window.ABS_WEEK_FIGHT = { animal, ends: weekEnd(2) };
    assert.equal(weeklyFight(d, pools.land).animal, animal);
    saved = JSON.stringify({ starts: { day: d, starts: ['extra-42-attempt'] } });
    assert.equal(weeklyFight(d, pools.land), null);
    const { state } = require('../lib/round-access');
    const account = { starts: { day: d, starts: ['ton-1-attempt'] } };
    window.ABS_USER = { allowance: state(account, now) };
    assert.equal(weeklyFight(d, pools.land).animal, animal);
    account.starts.starts.push('extra-42-attempt');
    window.ABS_USER.allowance = state(account, now);
    assert.equal(weeklyFight(d, pools.land), null);
    keepRound({ round: 42, animal, score: 100, picks: Array(7).fill('answer') });
    assert.equal(keptRounds().wait[0].animal, animal);
    const results = Array(7).fill({ grade: 'high', points: 75 });
    const { url, words } = shareText({ practice: true, day: 42, animal, results });
    assert.equal(url, 'https://example.invalid/score/525?s=42-honey-badger');
    assert.equal(words, `EXTREME DIFF: 525/700\n${squares(results)}\nSame 7 fights for you. Can you beat it?`);
    const round = guestExtra(new URL(url).searchParams.get('s'), pools.land);
    assert.deepEqual(dealExtra(round.seed, pools, round.animal), dealExtra(42, pools, animal));
});
