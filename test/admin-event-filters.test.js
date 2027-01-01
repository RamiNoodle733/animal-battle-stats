'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';
const dbPath = require.resolve('../lib/mongodb');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { connectToDatabase: async () => {} } };
const handler = require('../api/community');
const User = require('../lib/models/User');
const Deleted = require('../lib/models/DeletedAccount');
process.env.ABS_OWNER_USER_IDS = '64b7f0c2a1b2c3d4e5f60718';
const SiteActivity = require('../lib/models/SiteActivity');
const { signToken } = require('../lib/auth');
const token = signToken({ userId: '64b7f0c2a1b2c3d4e5f60718', username: 'RamiNoodle733' }, { expiresIn: 60 });
function response() {
    return { statusCode: 200, setHeader() {}, getHeader() { return undefined; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}
async function withModels(run) {
    const live = User.find, copies = Deleted.find;
    User.find = Deleted.find = async () => [];
    const original = { findById: User.findById, find: SiteActivity.find, countDocuments: SiteActivity.countDocuments };
    let finds = []; let counts = [];
    User.findById = () => ({ select: () => ({ lean: async () => ({ _id: process.env.ABS_OWNER_USER_IDS, role: 'admin', username: 'Viewer' }) }) });
    SiteActivity.find = (query) => { finds.push(structuredClone(query)); return { sort: () => ({ limit: () => ({ select: () => ({ lean: async () => [] }) }) }) }; };
    SiteActivity.countDocuments = async (query) => { counts.push(structuredClone(query)); return 123; };
    try { await run({ finds, counts }); } finally { User.find = live; Deleted.find = copies; User.findById = original.findById; SiteActivity.find = original.find; SiteActivity.countDocuments = original.countDocuments; }
}
const request = (query) => ({ method: 'GET', query: { action: 'admin-analytics', ...query }, headers: { authorization: `Bearer ${token}` } });
test('owner-only event filters reach the database and pagination does not change totals', () => withModels(async ({ finds, counts }) => {
    const res = response();
    await handler(request({ hideMe: '1', exclude: 'Other', country: 'us', region:'TX', city:'Houston', audience:'accounts', account:'Alice', from: '2026-10-01', to: '2026-10-12' }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.total, 123);
    assert.deepEqual(finds[0], counts[0]);
    assert.equal(finds[0].country, 'US');
    assert.equal(finds[0].region.$regex,'^TX$');assert.equal(finds[0].city.$regex,'^Houston$');assert.equal(finds[0].$and[1].username.$regex,'^Alice$');
    assert.equal(finds[0].$nor[1].username.$regex, '^viewer$');
    const next = response();
    await handler(request({ cursor: '64b7f0c2a1b2c3d4e5f60719', hideMe: '1' }), next);
    assert.equal(counts.length, 1);
    assert.ok(finds[1]._id.$lt);
}));
test('dropdown choices are owner-only and state and city facets respect location dependencies',()=>withModels(async()=>{
    const original=SiteActivity.aggregate;let pipeline;
    SiteActivity.aggregate=async(p)=>{pipeline=p;return [{countries:[{_id:'US',count:50}],accounts:[{_id:'Alice',count:10}]}];};
    try {
        const res=response();await handler(request({options:'1',country:'US',region:'TX'}),res);assert.equal(res.statusCode,200);assert.equal(res.body.data.options.accounts[0]._id,'Alice');
        assert.ok(pipeline[0].$match.$or[1].expiresAt.$gt instanceof Date);
        assert.equal(pipeline[1].$facet.cities[0].$match.country,'US');assert.equal(pipeline[1].$facet.cities[0].$match.region.$regex,'^TX$');
        User.findById=()=>({select:()=>({lean:async()=>({role:'user'})})});
        const denied=response();await handler(request({options:'1'}),denied);assert.equal(denied.statusCode,403);
        const guest=response();await handler({method:'GET',query:{action:'admin-analytics',options:'1'},headers:{}},guest);assert.equal(guest.statusCode,401);
    } finally {SiteActivity.aggregate=original;}
}));
test('reused links choose the current player, then a stable ID follows all pages, newest first or oldest first', t => withModels(async () => {
    const first = '1'.repeat(24), second = '2'.repeat(24);
    const at = new Date(300);
    User.find = async () => [
        { _id: first, username: 'River', createdAt: new Date(1), nameHistory: [{ oldUsername: 'Lake', newUsername: 'River', changedAt: new Date(100) }] },
        { _id: second, username: 'Lake', createdAt: new Date(200) }
    ];
    const entries = [
        { _id: '3'.repeat(24), username: 'Lake', accountId: first, occurredAt: at, eventType: 'signup' },
        { _id: '4'.repeat(24), username: 'River', accountId: first, occurredAt: at, eventType: 'login' },
        { _id: '5'.repeat(24), username: 'Lake', accountId: second, occurredAt: at, eventType: 'signup' }
    ];
    const sift = require('sift').default;
    let direction;
    SiteActivity.find = query => ({
        sort(order) { direction = order._id; assert.equal(order.occurredAt, direction); return this; },
        limit() { return this; }, select() { return this; },
        lean: async () => entries.filter(sift(query)).sort((a, b) => direction * a._id.localeCompare(b._id))
    });
    // The card on top has its own test (test/owner-directory.test.js).
    t.mock.method(require('../lib/admin'), 'ownerView', async user => ({ id: String(user._id), level: 4, private: { email: 'a@example.test' } }));
    const read = async params => {
        const res = response();
        await handler(request({ account: 'Lake', limit: '1', ...params }), res);
        assert.equal(res.statusCode, 200);
        return res.body.data;
    };
    const current = await read({});
    assert.equal(current.person.id, second);
    assert.equal(current.person.others[0].id, first);
    assert.deepEqual([current.person.username, current.person.level, current.person.private.email], ['Lake', 4, 'a@example.test']);
    assert.equal(current.events[0].accountId, second);
    for (const [order, from, to] of [['oldest', 0, 1], ['', 1, 0]]) {
        const page = await read({ accountId: first, order });
        assert.deepEqual([page.events[0].username, page.events[0].currentName], [entries[from].username, 'River']);
        assert.ok(page.nextCursor);
        const next = await read({ accountId: first, order, cursor: page.nextCursor });
        assert.equal(next.events[0].id, entries[to]._id);
        assert.equal(next.person, undefined, 'only the first page brings the card');
        assert.equal(next.nextCursor, null);
    }
}));

test('invalid view filters return a useful error before querying activity', () => withModels(async ({ finds }) => {
    const res = response();
    await handler(request({ exclude: '.*' }), res);
    assert.equal(res.statusCode, 400);
    assert.match(res.body.error, /valid account names/);
    assert.equal(finds.length, 0);
}));
test('event queries remain unavailable to guests and regular players', () => withModels(async ({ finds }) => {
    const guest = response();
    await handler({ method: 'GET', query: { action: 'admin-analytics' }, headers: {} }, guest);
    assert.equal(guest.statusCode, 401);
    User.findById = () => ({ select: () => ({ lean: async () => ({ role: 'user', username: 'Other' }) }) });
    const player = response();
    await handler(request({ hideMe: '1' }), player);
    assert.equal(player.statusCode, 403);
    assert.equal(finds.length, 0);
}));

const sift = require('sift').default;
const id = n => n.toString(16).padStart(24, '0');

function eventsFrom(rows) {
    SiteActivity.countDocuments = async q => rows.filter(sift(q)).length;
    SiteActivity.find = q => ({
        sort() { return this; }, select() { return this; },
        limit(n) { this.n = n; return this; },
        async lean() { return rows.filter(sift(q)).slice(0, this.n); }
    });
}

test('only the matched visible page gets owner contact summaries, including retained copies', () => withModels(async () => {
    const at = new Date(100);
    const live = ['Brook', 'Cloud', 'Reed', 'Shared', 'Shared', 'Later'].map((username, i) =>
        ({ _id: id(i + 1), username, createdAt: new Date(1) }));
    const reads = [];
    let removed = false;
    User.find = async (q, fields, options) => {
        if (!q._id) {
            assert.doesNotMatch(fields, /email|quickAt/);
            return live;
        }
        reads.push(q._id.$in);
        assert.equal(fields, 'email quickAt');
        assert.equal(options.lean, true);
        return [
            { _id: id(1), email: removed ? null : 'current@example.test', quickAt: at, passwordChangedAt: new Date(200) },
            { _id: id(2), email: 'user@Sub.No-Email.Invalid.', signupMethod: 'password', authProviders: [{ email: 'old@example.test' }] },
            { _id: id(3), email: 'name@no-email.invalid', quickAt: at }
        ].filter(sift(q));
    };
    Deleted.find = async (q, fields) => {
        assert.ok(q.expiresAt.$gt instanceof Date);
        if (!q._id) {
            assert.doesNotMatch(fields, /email|quickAt/);
            return [{ _id: id(7), deletedAt: new Date(300), user: { username: 'Old', createdAt: new Date(1) } }];
        }
        reads.push(q._id.$in);
        assert.equal(fields, 'user.email user.quickAt');
        return [{ _id: id(7), expiresAt: new Date(removed ? 0 : Date.now() + 60000), user: { email: 'copy@example.test' } }].filter(sift(q));
    };
    const rows = [[1,'Past'],[null,'Brook'],[2,'Cloud'],[3,'Reed'],[7,'Old'],[null,'Anonymous'],
        [null,'Shared'],[99,'Brook'],[null,'Missing'],[6,'Later']].map(([n, username], i) =>
        ({ _id: id(40 - i), username, accountId: n ? id(n) : null, occurredAt: at, eventType: 'login' }));
    const original = structuredClone(rows);
    eventsFrom(rows);
    const res = response(), headers = {};
    res.setHeader = (key, value) => { headers[key] = value; };
    await handler(request({ limit: '9' }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(headers['Cache-Control'], 'private, no-store');
    const { events, nextCursor } = res.body.data;
    assert.equal(nextCursor, id(32));
    assert.deepEqual(reads, [[id(1), id(2), id(3)], [id(7)]]);
    assert.deepEqual(events.slice(0, 5).map(e => e.ownerAccount), [
        { email: 'current@example.test', oneTap: true }, { email: 'current@example.test', oneTap: true },
        { email: null, oneTap: false }, { email: null, oneTap: true }, { email: 'copy@example.test', oneTap: false }
    ]);
    for (const e of events.slice(5)) assert.ok(!('ownerAccount' in e));
    assert.doesNotMatch(JSON.stringify(events.map(e => e.details)), /ownerAccount|@example/);
    assert.doesNotMatch(JSON.stringify(res.body), /old@example|quickAt|no-email\.invalid/i);
    assert.deepEqual(rows, original);
    // A second request must not reuse a removed address or a copy that expired after matching.
    removed = true;
    const fresh = response();
    await handler(request({ limit: '9' }), fresh);
    assert.deepEqual(fresh.body.data.events[0].ownerAccount, { email: null, oneTap: true });
    assert.ok(!('ownerAccount' in fresh.body.data.events[4]));
    assert.doesNotMatch(JSON.stringify(fresh.body), /@example/);
}));

test('Texas and Houston scope counts, pages and city choices while preserving exact filters', t => withModels(async () => {
    const locations = [
        ['US','TX','Houston'], ['US','Texas','Katy'], ['US','tx','Sugar Land'], ['US','TX','Austin'],
        ['US','MS','Houston'], ['CA','TX','Houston'], ['US','TX','Houston Heights'], ['US','TX','Springfield'],
        ['US','Texas','CYPRESS'], ['US','TX','The Woodlands'], ['US','TX','Pearland'], ['US','TX','Spring'],
        ['US','Texas','Tomball'], ['US','TX','Houston','Hidden'], ['US','TX','Unknown']
    ];
    const rows = locations.map(([country, region, city, username = 'Anonymous'], i) =>
        ({ country, region, city, username, occurredAt: new Date(100), _id: id(30 - i), eventType: 'site_visit' }));
    eventsFrom(rows);
    const read = async query => {
        const res = response();
        await handler(request({ exclude: 'Hidden', ...query }), res);
        assert.equal(res.statusCode, 200);
        return res.body.data;
    };
    assert.equal((await read({ country: 'US' })).total, 13);
    assert.equal((await read({ area: 'texas' })).total, 12);
    const first = await read({ country: 'US', area: 'houston', limit: '3' });
    assert.equal(first.total, 8);
    assert.equal(first.filters.area, 'houston');
    assert.deepEqual(first.events.map(e => e.id), [30,29,28].map(id));
    const next = await read({ area: 'houston', cursor: first.nextCursor });
    assert.equal(next.total, null);
    assert.deepEqual(next.events.map(e => e.id), [22,21,20,19,18].map(id));
    assert.equal((await read({ area: 'houston', city: 'Austin' })).total, 0);
    assert.equal((await read({ area: 'texas', region: 'TX', city: 'Katy' })).total, 0);
    const scopes = [];
    t.mock.method(SiteActivity, 'aggregate', async pipeline => {
        scopes.push(rows.filter(sift(pipeline[1].$facet.cities[0].$match)).map(row => row.city));
        return [{}];
    });
    for (const area of ['texas', 'houston']) await read({ options: '1', area, country: 'US' });
    assert.ok(scopes[0].includes('Austin') && !scopes[0].includes('Unknown'));
    assert.deepEqual(scopes[1], ['Houston','Katy','Sugar Land','CYPRESS','The Woodlands','Pearland','Spring','Tomball','Houston']);
}));

test('unknown or contradictory areas are rejected before events are queried', () => withModels(async ({ finds, counts }) => {
    for (const query of [{ area: '.*' }, { area: ['houston'] }, { area: 'texas', country: 'CA' }, { area: 'other', options: '1' }]) {
        const res = response();
        await handler(request(query), res);
        assert.equal(res.statusCode, 400);
    }
    assert.deepEqual([finds, counts], [[], []]);
}));

test('options, public stats, retired exports and denied requests never read page contacts', t => withModels(async () => {
    User.find = async (q, fields) => {
        assert.doesNotMatch(fields, /email|quickAt/);
        return [{ _id: id(1), username: 'Brook', createdAt: new Date(1) }];
    };
    t.mock.method(SiteActivity, 'aggregate', async () => [{ accounts: [{ _id: id(1), count: 1 }] }]);
    for (const name of ['User','Vote','Comment','ChatMessage','Presence']) {
        t.mock.method(require('../lib/models/' + name), 'countDocuments', async () => 1);
    }
    t.mock.method(require('../lib/models/SiteStats'), 'findOne', async () => ({ totalVisits: 1 }));
    t.mock.method(require('../lib/models/BattleStats'), 'aggregate', async () => []);
    const check = async (req, status) => {
        const res = response();
        await handler(req, res);
        assert.equal(res.statusCode, status);
        assert.doesNotMatch(JSON.stringify(res.body), /ownerAccount|quickAt|email/i);
    };
    await check(request({ options: '1' }), 200);
    await check({ method: 'GET', query: { action: 'stats' }, headers: {} }, 200);
    await check(request({ action: 'gone' }), 410);
    User.find = async () => assert.fail('must not load accounts');
    for (const role of ['moderator', 'admin']) {
        User.findById = () => ({ select: () => ({ lean: async () => ({ _id: id(22), role, username: 'Other' }) }) });
        await check(request({}), 403);
        await check(request({ options: '1' }), 403);
    }
}));
