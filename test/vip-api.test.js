'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { handleVip } = require('../lib/vip-api');
const vip = require('../lib/vip');
const User = require('../lib/models/User');
const { dayNumber } = require('../lib/extreme');
const { publicLooks } = require('../lib/player-profile');
const { countedAs } = require('../astro/src/lib/counted.mjs');

function request(query, actor = null, body, settings) {
    const req = { query, body, method: body ? 'POST' : 'GET', headers: {} };
    const response = {
        setHeader() {},
        status(status) { this.statusCode = status; return this; },
        json(data) { return { status: this.statusCode, ...data }; }
    };
    return handleVip(req, response, actor, settings);
}

test('a parent can check a public player and buy any named offer, with no membership or private details disclosed', async (t) => {
    const id = 'a'.repeat(24);
    const recipient = { _id: id, username: 'p' + id.slice(0, 5), profileAnimal: 'owl', vip: { n: 7, until: new Date(Date.now() + 100000) } };
    const offer = (plan) => ({ link: 'https://buy.stripe.com/' + plan, price: plan, each: plan });
    const settings = { first: 0, offers: { month: offer('month'), forever: { later: offer('forever') }, friends: { later: offer('friends') } } };
    t.mock.method(vip, 'salesCount', async () => 100);
    t.mock.method(vip, 'nextNumber', async () => 12);
    t.mock.method(User, 'findOne', async () => recipient);
    t.mock.method(User, 'findById', async () => recipient);
    const name = recipient.username;
    const { createRouter } = require('../server/routes');
    const router = createRouter(require('../vercel.json'));
    assert.equal(router.rewriteFor('/vip/for/' + name), '/vip');
    const { data } = await request({ name }, null, null, settings);
    assert.deepEqual(data.player, { name, username: name, animal: 'owl' });
    assert.equal(data.offers.length, 3);
    const initial = { first: 101, offers: { month: settings.offers.month,
        forever: { ...settings.offers.forever, first: offer('early') },
        friends: { ...settings.offers.friends, first: offer('group') } } };
    const preview = await request({ name }, null, null, initial);
    assert.deepEqual(preview.data.offers[1], { plan: 'forever', price: 'early', left: 1, first: 101, later: 'forever' });
    assert.equal((await request({ name, plan: 'forever', first: '1' }, null, null, settings)).status, 409);
    // A VIP's number stands on every list. That a player had one before, only that player hears.
    assert.equal(data.number, 7);
    recipient.vipSerial = 7;
    recipient.vip.until = new Date(1);
    assert.equal((await request({ name }, null, null, settings)).data.number, 12);
    assert.equal((await request({}, { id }, null, settings)).data.number, 7);
    assert.equal((await request({}, null, null, settings)).data.number, 12);
    for (const { plan } of data.offers) {
        const offer = await request({ name, plan }, null, null, settings);
        assert.equal(new URL(offer.data.link).searchParams.get('client_reference_id'), id);
        assert.equal(countedAs('vip_paid_' + plan), 'vip_paid_' + plan);
        assert.equal(countedAs('vip_tap_' + plan), 'vip_tap_' + plan);
    }
    recipient.vip.until = null;
    assert.equal((await request({ name, plan: 'friends' }, null, null, settings)).status, 409);
    assert.equal((await request({ name: '?' }, null, null, settings)).status, 400);
    assert.equal((await request({ take: 1 }, null, {})).status, 401);
    assert.equal((await request({ seats: 1 })).status, 401);
    assert.equal((await request({ calendar: 1 })).status, 403);
});

test('calendar writes only a practice score, with no BP, XP, tables, streak or unlock', {
    skip: !fs.existsSync('dist/data/animals-lite.json')
}, async (t) => {
    const actor = { id: 'a'.repeat(24) };
    const user = { vip: { n: 2, until: null } };
    const updates = [];
    t.mock.method(User, 'findById', () => ({ select: () => ({ lean: () => user }) }));
    t.mock.method(User, 'updateOne', async (filter, update) => updates.push(update));
    const day = dayNumber(Date.now()) - 1;
    const query = { calendar: 1 };
    const picks = Array(7).fill(null);
    assert.equal((await request(query, actor, { day, start: true })).status, 200);
    assert.deepEqual(updates.shift(), { $max: { ['pastScores.' + day]: -1 } });
    const response = await request(query, actor, { day, picks, score: 700 });
    assert.equal(response.status, 200);
    assert.deepEqual(response.data, { score: 0 });
    assert.deepEqual(updates, [{ $max: { ['pastScores.' + day]: 0 } }]);
    assert.equal((await request(query, actor, { day: day + 1, picks })).status, 400);
    user.vip.until = new Date(0);
    assert.equal((await request(query, actor, { day, picks })).status, 403);
    assert.equal(updates.length, 1);
});

test('a checked calendar replay adds a private extra only, never a daily result', async t => {
    const records = require('../lib/extreme-rounds');
    const extreme = require('../lib/extreme');
    const { fightersOf } = require('../lib/extreme-replay.mjs');
    const { compact } = require('../lib/battle-traits');
    const fighters = fightersOf(require('../lib/animal-metrics').rankAnimals(require('../animal_stats.json')).map(a => ({
        s: a.slug, n: a.name, atk: a.attack, def: a.defense, agi: a.agility, sta: a.stamina,
        int: a.intelligence, spl: a.special ?? a.special_attack, w: a.weight_kg, ...compact(a.name)
    })));
    const day = dayNumber(Date.now()) - 1;
    const { deal } = require('../astro/src/lib/extreme-diff.mjs');
    const used = new Set();
    const picks = deal(day, require('../data/extreme-diff-fighters.json')).map(({ slug, arena }) => {
        const animal = [...fighters[arena].keys()].find(s => !used.has(s) && s !== slug);
        used.add(animal);
        return animal;
    });
    t.mock.method(User, 'findById', () => ({ select: () => ({ lean: () => ({ vip: { n: 2 } }) }) }));
    t.mock.method(User, 'updateOne', async () => {});
    t.mock.method(extreme, 'loadFighters', async () => fighters);
    const saved = [];
    t.mock.method(records, 'store', async (u, rows) => saved.push(...rows.values()));
    const result = await request({ calendar: 1 }, { id: 'a'.repeat(24) }, { day, picks, attempt: 93 });
    assert.equal(result.status, 200);
    assert.equal(saved[0].r, -93);
    assert.equal(records.summarize(saved, {}, true).extra, 1);
    assert.equal(records.summarize(saved, {}, false).rounds, 0);
});

test('the public sign contains no payment fields when off or expired', () => {
    const looks = publicLooks({ vip: { n: 5, until: new Date(0), payment: 'hidden' } });
    assert.deepEqual(looks, { place: null, title: null, frame: null });
    if (!vip.vipSettings()) assert.deepEqual(publicLooks({ vip: { n: 5 } }), looks);
    for (const event of ['guest_limit', 'limit_typed', 'limit_join', 'account_limit', 'vip_open', 'vip_gift', 'vip_parent']) assert.equal(countedAs(event), event);
});

test('the counter hides past membership activity and rejects new membership events when off', async () => {
    const { tally } = await import('../edge/tally.mjs');
    const fetch = () => Response.json({ days: { today: { guest_limit: 1, vip_open: 1, trial_seen: 1 } }, hours: { hour: { account_limit: 2, trial_tap: 1 } } });
    const env = { TALLY: { idFromName: () => 0, get: () => ({ fetch }) } };
    const ask = body => tally(new Request('https://example.test/api/tally', body ? { method: 'POST', body } : {}), env);
    for (const name of ['vip_open', 'trial_seen', 'trial_tap']) assert.equal((await ask(name)).status, 400);
    for (const event of ['guest_limit', 'limit_typed', 'limit_join', 'came_ja_mid*20', 'ja_mid_start*20', 'ja_mid_more*20', 'came_ja_ton*20', 'ja_ton_start*20', 'ja_ton_finish*20']) assert.equal((await ask(event)).status, 204);
    const data = await (await ask()).json();
    assert.deepEqual(data.days.today, { guest_limit: 1 });
    assert.deepEqual(data.hours.hour, {});
    env.PUBLIC_ABS_VIP = 'on';
    for (const name of ['vip_open', 'trial_seen', 'trial_tap']) assert.equal((await ask(name)).status, 204);
    assert.deepEqual((await (await ask()).json()).days.today, { guest_limit: 1, trial_seen: 1 });
});

test('a disabled purchase endpoint is an invalid action, without a database or offer lookup', async t => {
    process.env.JWT_SECRET ||= require('node:crypto').randomUUID();
    process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/disabled-test';
    const handler = require('../api/auth');
    t.mock.method(vip, 'vipSettings', () => null);
    const res = {
        getHeader() {},
        setHeader() {},
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; }
    };
    for (const extra of [{}, { calendar: '1' }, { seats: '1' }, { plan: 'month' }]) {
        await handler({ method: 'GET', headers: {}, query: { action: 'vip', ...extra } }, res);
        assert.equal(res.code, 400);
        assert.deepEqual(res.body, { success: false, error: 'Invalid action' });
    }
});
