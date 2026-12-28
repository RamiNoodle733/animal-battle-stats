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
