'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';

const auth = require('../lib/auth');
const User = require('../lib/models/User');

function response() {
    return {
        headers: {},
        setHeader(name, value) { this.headers[name] = value; },
        getHeader(name) { return this.headers[name]; },
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; return this; },
        end() { return this; }
    };
}

test('prestige reward is guarded by the exact eligible state', async () => {
    const dbPath = require.resolve('../lib/mongodb');
    const siteEventsPath = require.resolve('../lib/site-events');
    const apiPath = require.resolve('../api/auth');
    const priorDb = require.cache[dbPath];
    const priorSiteEvents = require.cache[siteEventsPath];
    require.cache[dbPath] = {
        id: dbPath,
        filename: dbPath,
        loaded: true,
        exports: { connectToDatabase: async () => {} }
    };
    require.cache[siteEventsPath] = {
        id: siteEventsPath,
        filename: siteEventsPath,
        loaded: true,
        exports: { recordSiteEvent: async () => ({ success: true }) }
    };
    delete require.cache[apiPath];
    const handler = require('../api/auth');
    const originalFindById = User.findById;
    const originalFindOneAndUpdate = User.findOneAndUpdate;
    const eligibleUser = {
        _id: '507f1f77bcf86cd799439011',
        username: 'Player',
        level: 100,
        xp: 123,
        prestige: 2,
        battlePoints: 50
    };
    let updateFilter;
    User.findById = async () => eligibleUser;
    User.findOneAndUpdate = async (filter) => {
        updateFilter = filter;
        return null;
    };

    try {
        const token = auth.signToken({ userId: eligibleUser._id, username: eligibleUser.username });
        const res = response();
        await handler({
            method: 'POST',
            query: { action: 'prestige' },
            headers: { authorization: `Bearer ${token}` },
            body: {}
        }, res);

        assert.deepEqual(updateFilter, {
            _id: eligibleUser._id,
            level: 100,
            prestige: 2,
            xp: 123,
            lifetimeXp: { $in: [0, null] },
            prestigeFrom: null
        });
        assert.equal(res.code, 409);
        assert.equal(res.body.success, false);
        assert.match(res.body.error, /state changed/i);

        // An older account may not have these two fields, and to the database a missing number isn't zero.
        Object.assign(eligibleUser, { prestige: 0, xp: 0 });
        await handler({ method: 'POST', query: { action: 'prestige' }, headers: { authorization: `Bearer ${token}` }, body: {} }, response());
        assert.deepEqual([updateFilter.prestige, updateFilter.xp], [{ $in: [0, null] }, { $in: [0, null] }]);
        // A save already showing level 100 can take the same lift in this grant.
        const { totalXpForLevel, getBpForLevelUp } = require('../lib/xpSystem');
        Object.assign(eligibleUser, { level: 99, lifetimeXp: totalXpForLevel(100) + 8 });
        User.findOneAndUpdate = async (filter, update) => {
            assert.equal(filter.level, 99);
            Object.assign(eligibleUser, update.$set);
            eligibleUser.battlePoints += update.$inc.battlePoints;
            return eligibleUser;
        };
        const prestige = (body = {}) => handler({ method: 'POST', query: { action: 'prestige' }, headers: { authorization: `Bearer ${token}` }, body }, response());
        await prestige();
        assert.deepEqual([eligibleUser.level, eligibleUser.xp, eligibleUser.prestige], [1, 8, 1]);
        await prestige();
        assert.equal(eligibleUser.battlePoints, 50 + 1000 + getBpForLevelUp(100));
        assert.equal(eligibleUser.prestigeFrom, totalXpForLevel(100));
        // The previous release reads the whole lifetime curve and gates a repeat on prestigeAt.
        assert.ok(eligibleUser.prestigeAt > eligibleUser.lifetimeXp);

        const full = totalXpForLevel(100);
        const saved = { ...eligibleUser, level: 100, xp: 3973, lifetimeXp: 2 * full + 3973, battlePoints: 10 };
        const snapshot = { ...saved };
        User.findById = async () => ({ ...snapshot });
        const sift = require('sift');
        let writes = 0;
        User.findOneAndUpdate = async (filter, update) => {
            assert.equal(filter.lifetimeXp, snapshot.lifetimeXp);
            assert.equal(filter.prestigeFrom, snapshot.prestigeFrom ?? null);
            if (!sift(filter)(saved)) return null;
            writes++;
            Object.assign(saved, update.$set);
            saved.battlePoints += update.$inc.battlePoints;
            return { ...saved };
        };
        await Promise.all([prestige(), prestige()]);
        assert.equal(writes, 1);
        assert.deepEqual([saved.prestige, saved.level, saved.xp, saved.prestigeFrom], [2, 52, 38, full * 2]);
        const paid = require('../lib/xpSystem').processXpAward(1, 0, 3973).totalBpEarned;
        assert.equal(saved.battlePoints, 1010 + paid);
        assert.equal(saved.prestigeAt, saved.lifetimeXp + full);
        Object.assign(saved, { prestige: 1, level: 100, xp: 3973, lifetimeXp: full + 3973, prestigeFrom: undefined, battlePoints: 10 });
        Object.assign(snapshot, saved);
        await prestige();
        assert.deepEqual([saved.level, saved.xp, saved.prestige, saved.battlePoints], [52, 38, 1, 10 + paid]);

        // A second request sent by a stale tab can arrive after the first has already committed.
        Object.assign(saved, { prestige: 0, level: 100, xp: full, lifetimeXp: 2 * full, prestigeFrom: undefined, battlePoints: 0 });
        Object.assign(snapshot, saved);
        await prestige({ expectedPrestige: 1 });
        Object.assign(snapshot, saved);
        const balance = saved.battlePoints;
        await prestige({ expectedPrestige: 1 });
        assert.deepEqual([saved.level, saved.prestige, saved.battlePoints], [100, 1, balance]);
        await prestige({ expectedPrestige: 2 });
        assert.deepEqual([saved.level, saved.prestige, saved.battlePoints], [1, 2, balance + 1000]);
    } finally {
        User.findById = originalFindById;
        User.findOneAndUpdate = originalFindOneAndUpdate;
        delete require.cache[apiPath];
        if (priorDb) require.cache[dbPath] = priorDb;
        else delete require.cache[dbPath];
        if (priorSiteEvents) require.cache[siteEventsPath] = priorSiteEvents;
        else delete require.cache[siteEventsPath];
    }
});
