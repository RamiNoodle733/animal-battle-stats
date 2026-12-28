'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { Types } = require('mongoose');
const Round = require('../lib/models/OwnRound');
const User = require('../lib/models/User');
const Notice = require('../lib/models/Notice');
const Bucket = require('../lib/models/RateLimitBucket');
const { ACTIONS, table, newsWords } = require('../lib/own-round');
const { tell } = require('../lib/news');
const { DAY } = require('../lib/game-day.mjs');
const { makingLimit, OWN_CONNECTION } = require('../lib/allowance.mjs');
const { chosen, opponents, closeWins } = require('../astro/src/lib/own-round.mjs');
const { CODE } = require('../astro/src/lib/league.mjs');
const { fightAll, fightersOf } = require('../lib/extreme');
const engine = require('../js/battle-engine');
const pools = require('../data/extreme-diff-fighters.json');
const pool = opponents(pools);
const slugs = [...pools.water.slice(0, 2), ...pools.land.slice(0, 5)];
const guest = { name: '  Red   Team ', key: 'q'.repeat(24), address: 'test', slugs };
const now = Date.UTC(2026, 11, 28);
const query = value => ({ lean: async () => value, select() { return this; } });

test('only seven different daily opponents, kept in order with their own arenas', () => {
    const fights = chosen(slugs, pool);
    assert.deepEqual(fights.map(f => f.slug), slugs);
    assert.equal(fights[0].arena, 'water');
    assert.equal(fights.at(-1).arena, 'land');
    assert.equal(pool.get('goose').arena, 'water');
    for (const bad of [null, {}, slugs.slice(1), [...slugs, 'goose'], [...slugs.slice(1), slugs[1]], [...slugs.slice(1), '__proto__']]) {
        assert.equal(chosen(bad, pool), null);
    }
});

test('the maker counts only wins with at most 15 HP, excluding the opponent itself', () => {
    const models = { water: new Map([['same', 51], ['one', 51], ['two', 55], ['loss', 30], ['too easy', 95]]) };
    assert.equal(closeWins({ ...engine, compareGroups: n => ({ probability: n / 100 }) }, models, { slug: 'same', arena: 'water' }), 2);
});

test('the counter knows only the five steps of a shared round', () => {
    const { countedAs } = require('../astro/src/lib/counted.mjs');
    for (const name of ['own_open', 'own_made', 'own_play', 'own_finish', 'own_make_again']) assert.equal(countedAs(name), name);
    assert.equal(countedAs('own_unknown'), '');
});

test('making limits are separate from playing and have no free trial', () => {
    assert.deepEqual([makingLimit(null, false), makingLimit({}, false), makingLimit({}, true), makingLimit({}, true, true)], [1, 20, 3, null]);
});

test('invalid requests spend nothing, then browser and connection limits apply even with a new key', async t => {
    const counts = new Map();
    t.mock.method(Bucket, 'findOneAndUpdate', ({ _id, count }) => {
        const n = (counts.get(_id) || 0) + 1;
        counts.set(_id, n);
        return query(n <= count.$lt ? { count: n } : null);
    });
    const made = [];
    t.mock.method(Round, 'create', async doc => made.push(doc));
    await assert.rejects(ACTIONS.make({ ...guest, name: 'www.example.org' }, now), { why: 'name' });
    await assert.rejects(ACTIONS.make({ ...guest, slugs: [] }, now), { why: 'animals' });
    assert.equal(counts.size, 0);
    const { code } = await ACTIONS.make(guest, now);
    assert.match(code, CODE);
    assert.equal(made[0].name, 'Red Team');
    assert.equal(+made[0].expiresAt, now + 90 * DAY);
    assert.notEqual(made[0].guest, guest.key);
    await assert.rejects(ACTIONS.make(guest, now), { why: 'guest' });
    for (let i = 1; i < OWN_CONNECTION; i++) await ACTIONS.make({ ...guest, key: guest.key + i }, now);
    await assert.rejects(ACTIONS.make({ ...guest, key: guest.key + OWN_CONNECTION }, now), { why: 'guest' });
    assert.equal(made.length, OWN_CONNECTION);
    await ACTIONS.make(guest, now + DAY);
});

test('account names are read again, the maker is marked, pending guests are private and ties stay in order', async t => {
    const user = new Types.ObjectId();
    const account = { _id: user, username: 'RedTeam' };
    t.mock.method(User, 'find', () => query([account]));
    const round = { user, players: [
        { user, score: 340, at: new Date(now) }, { guest: 'x', name: 'Blue', score: 350, at: new Date(now) },
        { guest: 'y', score: 700 }, { name: 'Gold', guest: 'z', score: 340, at: new Date(now + 1) }
    ] };
    const result = await table(round, { guest: 'x' });
    assert.deepEqual(result.rows.map(r => r.name), ['Blue', 'RedTeam', 'Gold']);
    assert.equal(result.rows[0].you, true);
    assert.equal(result.rows[1].made, true);
    assert.ok(!JSON.stringify(result).includes(String(user)));
    account.requiresUsernameChange = true;
    assert.equal((await table(round, { user })).rows[1].name, 'Player');
    assert.equal((await table(round, { guest: 'y' })).needsName, true);
});

test('the bell uses one key a day and fresh names and scores', async t => {
    const to = new Types.ObjectId();
    const code = 'bc23456';
    const sent = new Map();
    t.mock.method(Notice, 'updateOne', async ({ _id }, { $setOnInsert }) => sent.set(_id, { _id, ...$setOnInsert }));
    for (const time of [now, now + 1, now + DAY]) await tell('round', { to, code, now: time });
    assert.equal(sent.size, 2);
    const players = [{ name: 'Blue', guest: 'x', score: 370, at: new Date(now) }];
    t.mock.method(Round, 'find', () => query([{ _id: code, user: to, players }]));
    const lines = () => newsWords([...sent.values()]).then(m => [...m.values()]);
    assert.deepEqual(await lines(), ['Blue played your round: 370.']);
    players.push({ name: 'Gold', guest: 'y', score: 420, at: new Date(now + 2) });
    assert.deepEqual(await lines(), ['2 people played your round. Gold leads with 420.']);
});

test('round links hide the opponents and point to a dedicated card', async () => {
    const { linkPreview, pageFor, roundOf } = require('../server/player-links');
    assert.equal(pageFor('/round/bc23456'), '/round');
    assert.equal(pageFor('/round/missing'), '/round');
    assert.equal(roundOf('/round-card/bc23456.jpg'), 'bc23456');
    const html = linkPreview('<head><title>Round</title></head>', '/round/bc23456', new URLSearchParams());
    assert.match(html, /round-card\/bc23456\.jpg/);
    assert.ok(!slugs.some(s => html.includes(s)));
    const { drawRound } = require('../server/round-card');
    const image = await require('@napi-rs/canvas').loadImage(await drawRound('.', { maker: 'Blue' }, { image: 'images/animals/goose.png' }));
    assert.deepEqual([image.width, image.height], [1200, 630]);
});

const built = ['dist', '.cache/astro-dist'].find(dir => fs.existsSync(dir + '/data/animals-lite.json'));
test('every choice has a close win and the server replays real picks once', { skip: !built && 'build the animal index first' }, async t => {
    const old = process.env.ABS_STATIC_DIR;
    t.after(() => { if (old) process.env.ABS_STATIC_DIR = old; else delete process.env.ABS_STATIC_DIR; });
    process.env.ABS_STATIC_DIR = built;
    const models = fightersOf(JSON.parse(fs.readFileSync(built + '/data/animals-lite.json')));
    for (const foe of pool.values()) assert.ok(closeWins(engine, models, foe) > 0, foe.slug);
    const fights = chosen(slugs, pool);
    const { closest } = require('../astro/src/lib/extreme-diff.mjs');
    const picks = [];
    for (const { arena, slug } of fights) picks.push(closest(engine, models[arena], slug, arena, picks, 1)[0].slug);
    picks[6] = null;
    const round = { _id: 'bc23456', name: 'Red', guest: 'x', fights, players: [] };
    t.mock.method(Round, 'findOne', () => query(round));
    t.mock.method(Round, 'updateOne', async () => {});
    t.mock.method(Round, 'findOneAndUpdate', (filter, update) => {
        assert.deepEqual(filter.players.$not.$elemMatch, { guest: update.$push.players.guest });
        round.players.push(update.$push.players);
        return query(round);
    });
    const sent = { ...guest, code: round._id, picks, score: 700 };
    await assert.rejects(ACTIONS.finish({ ...sent, picks: slugs }), { why: 'picks' });
    assert.equal((await ACTIONS.finish(sent)).needsName, true);
    await ACTIONS.finish({ ...sent, picks: Array(7).fill(null) });
    assert.equal(round.players.length, 1);
    assert.equal(round.players[0].score, fightAll(fights, picks, models).score);
    assert.ok(round.players[0].score > 0 && round.players[0].score < 700);
});
