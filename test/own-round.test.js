'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { Types } = require('mongoose');
const { createHash } = require('node:crypto');
const settings = require('../data/own-rounds.json');
const Round = require('../lib/models/OwnRound');
const User = require('../lib/models/User');
const Notice = require('../lib/models/Notice');
const Bucket = require('../lib/models/RateLimitBucket');
const { ACTIONS, table, newsWords, preview } = require('../lib/own-round');
const { tell } = require('../lib/news');
const { DAY } = require('../lib/game-day.mjs');
const { makingLimit, OWN_CONNECTION } = require('../lib/allowance.mjs');
const { chosen, opponents, closeWins, guestPlace, standingLine, medalPlace } = require('../astro/src/lib/own-round.mjs');
const { guestLine } = require('../astro/src/lib/own-guest.mjs');
const { CODE } = require('../astro/src/lib/league.mjs');
const { fightAll, fightersOf } = require('../lib/extreme');
const engine = require('../js/battle-engine');
const pools = require('../data/extreme-diff-fighters.json');
const pool = opponents(pools);
const slugs = [...pools.water.slice(0, 2), ...pools.land.slice(0, 5)];
const guest = { name: '  Red   Team ', key: 'q'.repeat(24), address: 'test', slugs };
const now = Date.UTC(2026, 11, 28);
const query = value => ({ lean: async () => value, select() { return this; } });
const digest = key => createHash('sha256').update('own:' + key).digest('hex');

test('standings compare the first score to the nearest rival, counting the point needed to pass', () => {
    const mine = { name: 'Blue', score: 300, you: true };
    const gold = { name: 'Gold', score: 339 };
    const red = { name: 'Red', score: 260 };
    assert.equal(standingLine([mine, red]), 'You lead by 40 points.');
    assert.equal(standingLine([mine, { ...red, score: 299 }]), 'You lead by 1 point.');
    assert.equal(standingLine([{ score: 500 }, gold, mine, red]), '40 points more and you pass Gold.');
    const tied = { ...red, score: 300 };
    assert.equal(standingLine([gold, mine, tied]), 'Tied with Red.');
    assert.equal(standingLine([tied, mine]), 'Tied with Red.');
    assert.equal(standingLine([mine]), "You're the first one. Send it to a friend.");
    assert.equal(standingLine([gold]), '');
    assert.equal(standingLine([]), '');
});

test('standings use the same replacement as the table for a blocked nickname', async () => {
    const blocked = require('../config/moderation.json').categories.profanity.terms[0].replace(/^[*=~]/, '');
    const { rows } = await table({ players: [
        { guest: 'a', name: blocked, score: 339 }, { guest: 'b', name: 'Blue', score: 300 }
    ] }, { guest: 'b' });
    assert.equal(rows[0].name, 'Player');
    assert.equal(standingLine(rows), '40 points more and you pass Player.');
});

test('only a first attempt on a podium with at least two scores has a medal', () => {
    for (const place of [1, 2, 3]) {
        assert.equal(medalPlace(Math.max(2, place), place, false), place);
        assert.equal(medalPlace(4, place, true), null);
        assert.equal(medalPlace(1, place, false), null);
    }
    for (const place of [null, 0, 4, 5000]) assert.equal(medalPlace(5000, place, false), null);
});

test('unnamed scores stand behind ties, including players outside the first 100', async () => {
    assert.equal(guestLine(1, 0), "You're the first one. Put your name on it.");
    const rows = [{ score: 400 }, { score: 300 }, { score: 200 }];
    assert.equal(guestLine(guestPlace(rows, 350), rows.length), "You're 2nd of 4. Put your name on it.");
    assert.equal(guestPlace(rows, 300), 3);
    for (const expected of ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '111th']) {
        assert.equal(guestLine(parseInt(expected, 10), 120), "You're " + expected + ' of 121. Put your name on it.');
    }
    const players = Array.from({ length: 112 }, (_, i) => ({ guest: String(i), name: 'Blue', score: 400 - i }));
    players.push({ guest: 'pending', score: 291 });
    const data = await table({ players }, { guest: 'pending' });
    assert.equal(data.rows.length, 100);
    assert.equal(guestLine(data.guestPlace, data.count), "You're 111th of 113. Put your name on it.");
});

function friendScene(t) {
    const motion = new EventTarget();
    globalThis.matchMedia = () => motion;
    globalThis.window = new EventTarget();
    globalThis.document = new EventTarget();
    globalThis.innerWidth = 390;
    t.after(() => {
        delete globalThis.innerWidth;
        delete globalThis.matchMedia;
        delete globalThis.window;
        delete globalThis.document;
    });
    const { friendEffect } = require('../astro/src/scripts/round-end.js');
    const { sfx, setSound } = require('../astro/src/scripts/sfx.js');
    const knock = t.mock.method(sfx, 'knock', () => {});
    const slam = t.mock.method(sfx, 'slam', () => {});
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const animate = () => ({ cancel() {} });
    const total = { textContent: 350, animate };
    const style = () => ({ removeProperty(name) { delete this[name]; } });
    const children = Array.from({ length: 7 }, () => ({ animate, classList: { contains: () => false }, style: style() }));
    const root = { dataset: {}, querySelector: selector => selector.startsWith('[data-kept]') ? null : selector === '[data-strip]' ? { children } : total };
    const medal = { animate: t.mock.fn(animate), style: style(), getBoundingClientRect: () => ({ left: 13, width: 108 }) };
    const place = { animate, firstChild: medal, querySelector: tag => tag === 'img' ? medal : null };
    return { root, total, children, medal, place, motion, knock, slam, setSound, start: () => friendEffect(root, 350) };
}

test('friend effects count all seven even with sound off, but stop on a tap, a hidden tab or reduced motion', t => {
    const { start, total, children, motion, knock, root, setSound } = friendScene(t);
    start();
    for (let i = 1; i <= 7; i++) {
        if (i === 3) setSound(false);
        t.mock.timers.tick(92);
        assert.equal(total.textContent, 50 * i);
        assert.equal(children.filter(node => node.style.background).length, 7 - i);
    }
    t.mock.timers.tick(300);
    assert.equal(knock.mock.callCount(), 7);
    for (const event of ['click', 'visibilitychange']) {
        start();
        t.mock.timers.tick(92);
        assert.equal(total.textContent, 50);
        document.dispatchEvent(new Event(event));
        assert.equal(total.textContent, 350);
        assert.equal(root.dataset.prize, 'done');
    }
    document.hidden = true;
    assert.equal(start(), undefined);
    document.hidden = false;
    motion.matches = true;
    assert.equal(start(), undefined);
    motion.matches = false;
    assert.equal(total.textContent, 350);
    t.mock.timers.tick(1000);
    assert.equal(knock.mock.callCount(), 9);
    setSound(true);
});

test('early and late medals drop once, after the last square and its knock', t => {
    const { start, place, medal, slam, setSound } = friendScene(t);
    setSound(false);
    const early = start();
    t.mock.timers.tick(92);
    early(place);
    t.mock.timers.tick(6 * 92);
    t.mock.timers.tick(189);
    assert.equal(medal.style.visibility, 'hidden');
    assert.equal(medal.animate.mock.callCount(), 0);
    t.mock.timers.tick(1);
    assert.equal(medal.style.visibility, undefined);
    assert.equal(medal.animate.mock.callCount(), 1);
    // At the edge of a phone it starts smaller, so that the screen doesn't cut it off.
    const big = Number(medal.animate.mock.calls[0].arguments[0][0].transform.match(/scale\(([\d.]+)\)/)[1]);
    assert.ok(big >= 1.2 && 13 + 54 - 54 * big > -10, String(big));
    t.mock.timers.tick(225);
    t.mock.timers.tick(300);
    assert.equal(slam.mock.callCount(), 1);
    const late = start();
    t.mock.timers.tick(7 * 92);
    t.mock.timers.tick(190);
    late(place);
    assert.equal(medal.style.visibility, undefined);
    assert.equal(medal.animate.mock.callCount(), 3);
    t.mock.timers.tick(225);
    t.mock.timers.tick(300);
    assert.equal(slam.mock.callCount(), 2);
    setSound(true);
});

test('skipping before or after the answer and missing the download always leave a visible, still medal', t => {
    const { start, root, place, medal } = friendScene(t);
    for (const early of [true, false]) {
        const land = start();
        if (early) land(place);
        document.dispatchEvent(new Event('click'));
        if (!early) land(place);
        assert.equal(medal.style.visibility, undefined);
        t.mock.timers.tick(2000);
    }
    const { friendEffect } = require('../astro/src/scripts/load-effects.js');
    const missed = friendEffect(root, 350);
    missed?.(place);
    assert.equal(root.dataset.prize, 'done');
    assert.equal(medal.style.visibility, undefined);
    assert.equal(medal.animate.mock.callCount(), 0);
});

function configure(t, stream, kept = [], makers = {}) {
    const before = { ...settings };
    t.after(() => Object.assign(settings, before));
    Object.assign(settings, { stream, kept, makers });
}

test('the stream has ten daily makes and uses no network allowance or expiry', async t => {
    configure(t, digest(guest.key));
    const counts = new Map();
    t.mock.method(Bucket, 'findOneAndUpdate', ({ _id, count }) => {
        assert.equal(count.$lt, 10);
        const n = (counts.get(_id) || 0) + 1;
        counts.set(_id, n);
        return query(n <= count.$lt ? { count: n } : null);
    });
    const made = t.mock.method(Round, 'create', async doc => {
        assert.ok(!Object.hasOwn(doc, 'expiresAt'));
    });
    for (let i = 0; i < 10; i++) await ACTIONS.make(guest, now);
    await assert.rejects(ACTIONS.make(guest, now), { status: 429, why: 'busy' });
    assert.equal(counts.size, 1);
    await ACTIONS.make(guest, now + DAY);
    assert.equal(made.mock.callCount(), 11);
});

test('our own round says who we are, on the page and on its picture', async t => {
    const code = 'bbbbbbb';
    configure(t, null, [code], { [code]: 'Animal Battle Stats' });
    const round = { _id: code, name: 'The makers', guest: digest(guest.key), fights: slugs.map(slug => ({ slug })), players: [] };
    t.mock.method(Round, 'findOne', () => query(round));
    t.mock.method(Round, 'aggregate', async () => [{ ...round, count: 0, lead: null }]);
    assert.equal((await preview(code, now)).maker, 'Animal Battle Stats');
    assert.equal((await ACTIONS.see({ code, key: 'z'.repeat(24) }, now)).maker, 'Animal Battle Stats');
    settings.makers = {};
    assert.equal((await preview(code, now)).maker, 'The makers');
});

test('a kept code has no expiry even on creation, and old guest rounds lose it once on open', async t => {
    const code = 'bbbbbbb';
    configure(t, null, [code]);
    t.mock.method(require('node:crypto'), 'randomInt', () => require('../astro/src/lib/league.mjs').LETTERS.indexOf('b'));
    t.mock.method(Bucket, 'findOneAndUpdate', () => query({ count: 1 }));
    let round;
    t.mock.method(Round, 'create', async doc => { round = doc; });
    assert.deepEqual(await ACTIONS.make(guest, now), { code });
    assert.ok(!Object.hasOwn(round, 'expiresAt'));
    round.expiresAt = new Date(now + DAY);
    round.players = [];
    t.mock.method(Round, 'findOne', () => query(round));
    const unset = t.mock.method(Round, 'updateOne', async (filter, update) => {
        assert.deepEqual(filter, { _id: code, expiresAt: { $exists: true } });
        assert.deepEqual(update, { $unset: { expiresAt: 1 } });
        delete round.expiresAt;
    });
    await ACTIONS.play({ code }, now);
    await ACTIONS.play({ code }, now);
    assert.equal(unset.mock.callCount(), 1);
});

for (const kind of ['stream', 'kept']) test(kind + ' hides old scores, frees the name and never extends the round', async t => {
    const code = 'bc23456';
    const maker = 'a'.repeat(64);
    configure(t, kind === 'stream' ? maker : null, kind === 'kept' ? [code] : []);
    const sent = { ...guest, code, picks: Array(7).fill(null), name: 'Blue' };
    const since = now - 90 * DAY;
    const round = { _id: code, guest: maker, fights: chosen(slugs, pool), players: [
        { guest: digest(guest.key), at: new Date(since - 1), name: 'Blue', score: 700 },
        { guest: 'b', at: new Date(since), name: 'Green', score: 100 }
    ] };
    t.mock.method(require('../lib/extreme'), 'loadFighters', async () => ({}));
    t.mock.method(Round, 'findOne', () => query(round));
    t.mock.method(Round, 'find', () => query([round]));
    const before = await ACTIONS.scores(sent, now);
    assert.equal(before.played, false);
    assert.equal(before.count, 1);
    assert.deepEqual(before.rows.map(r => r.name), ['Green']);
    assert.equal((await newsWords([{ href: '/round/' + code, createdAt: new Date(since - 1) }], now)).size, 0);
    const pull = t.mock.method(Round, 'updateOne', async (filter, update) => {
        assert.equal(filter._id, code);
        assert.deepEqual(update, { $pull: { players: { at: { $lt: new Date(since) } } } });
        round.players.shift();
    });
    t.mock.method(Round, 'findOneAndUpdate', (filter, update) => {
        assert.equal(pull.mock.callCount(), 1);
        assert.ok(!update.$max);
        if (update.$push) round.players.push(update.$push.players);
        else round.players.at(-1).name = update.$set['players.$[row].name'];
        return query(round);
    });
    assert.ok((await ACTIONS.finish(sent, now)).needsName);
    const result = await ACTIONS.name(sent, now);
    assert.equal(result.place, 2);
    assert.equal(result.count, 2);
    assert.deepEqual(await ACTIONS.finish(sent, now), result);
    assert.equal(pull.mock.callCount(), 1);
});

test('only the top 100 and the visitor need names, including at 5000 players', async t => {
    const players = Array.from({ length: 5000 }, (_, i) => ({
        user: new Types.ObjectId(), score: 700 - Math.floor(i / 10), at: new Date(now + i), animal: 'goose'
    }));
    const lookup = t.mock.method(User, 'find', () => query([]));
    const result = await table({ players }, players.at(-1), now);
    assert.equal(result.count, 5000);
    assert.equal(result.place, 5000);
    assert.equal(result.rows.length, 101);
    assert.equal(result.rows[99].score, 691);
    assert.ok(result.rows[100].you);
    assert.equal(lookup.mock.calls[0].arguments[0]._id.$in.length, 101);
    assert.ok(Buffer.byteLength(JSON.stringify(result)) < 10000);
    const top = await table({ players }, players[99], now);
    assert.equal(top.rows.length, 100);
    assert.equal(top.place, 100);
    assert.equal(top.rows.filter(row => row.you).length, 1);
});

test('the maker gets the 50 newest summaries before any names are fetched', async t => {
    t.mock.method(Round, 'aggregate', async stages => {
        assert.deepEqual(stages.slice(1, 3), [{ $sort: { at: -1 } }, { $limit: 50 }]);
        return [{ _id: 'bc23456', fights: chosen(slugs, pool), count: 201, lead: { name: 'Gold', score: 400 } }];
    });
    assert.deepEqual((await ACTIONS.mine(guest, now)).rounds, [
        { code: 'bc23456', slugs, count: 201, lead: { name: 'Gold', score: 400 } }
    ]);
});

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

test('the counter knows only the six steps of a shared round', () => {
    const { countedAs } = require('../astro/src/lib/counted.mjs');
    for (const name of ['own_open', 'own_made', 'own_play', 'own_finish', 'own_make_again', 'own_today']) assert.equal(countedAs(name), name);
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
