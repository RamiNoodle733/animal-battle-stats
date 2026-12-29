'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const User = require('../lib/models/User');
const Claim = require('../lib/models/RewardClaim');
const Ballot = require('../lib/models/MatchupVoteBallot');
const Matchup = require('../lib/models/MatchupVote');
const { ACTIONS } = require('../lib/economy');

test('simultaneous fight votes and a retried payment each settle once with missing indexes', async t => {
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/index-test';
    process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
    t.mock.method(require('../lib/indexes'), 'indexUnconfirmed', () => true);
    t.mock.method(require('../lib/mongodb'), 'connectToDatabase', async () => {});
    t.mock.method(require('../lib/distributed-rate-limit'), 'enforceRateLimit', async () => true);
    t.mock.method(require('../lib/site-events'), 'recordSiteEvent', async () => {});
    const rewards = require('../lib/rewards');
    t.mock.method(rewards, 'grantCard', async () => null);
    const handler = require('../api/battles');
    let saved = new User({ username: 'RiverHeron', xp: 0, lifetimeXp: 0, battlePoints: 0 });
    const userId = String(saved._id);
    const sessionToken = require('../lib/auth').signToken({ userId, username: saved.username });
    const receipts = [];
    let retries = 0;
    // Simulate a snapshot and the driver's transaction retry on a user write
    // conflict. The receipt collection deliberately accepts duplicate keys.
    t.mock.method(mongoose, 'startSession', async () => ({
        async withTransaction(work) {
            for (;;) {
                this.version = saved;
                this.snapshot = receipts.slice();
                this.writes = [];
                await work();
                if (saved !== this.version) { retries++; continue; }
                saved = this.user;
                receipts.push(...this.writes);
                return;
            }
        },
        async endSession() {}
    }));
    t.mock.method(User, 'findById', () => ({
        session: async s => User.hydrate(s.version.toObject()),
        then: resolve => resolve(saved)
    }));
    t.mock.method(User.prototype, 'save', async function save({ session }) { session.user = this; });
    t.mock.method(Claim, 'exists', ({ claimKey }) => ({
        session: async s => s.snapshot.some(doc => claimKey.$in.includes(doc.claimKey))
    }));
    t.mock.method(Claim, 'create', async (rows, { session }) => session.writes.push(...rows));
    let ballot;
    t.mock.method(Ballot, 'exists', async () => false);
    t.mock.method(Ballot, 'create', async row => {
        if (row._id && row._id === ballot?._id) throw Object.assign(new Error(), { code: 11000 });
        ballot = row;
    });
    t.mock.method(Ballot, 'findOne', async () => ballot);
    t.mock.method(Matchup, 'findOne', async () => null);
    const tally = t.mock.method(Matchup, 'findOneAndUpdate', async () => null);
    async function vote() {
        const req = { method: 'POST', query: { action: 'matchup_votes' },
            headers: { authorization: 'Bearer ' + sessionToken },
            body: { animal1: 'African Elephant', animal2: 'Honey Badger', votedFor: 'African Elephant' } };
        return handler(req, { setHeader() {}, getHeader() {}, status(n) { assert.equal(n, 200); return this; }, json: data => data });
    }
    const results = await Promise.all([vote(), vote()]);
    const { xp, coins } = ACTIONS.matchup_call;
    assert.equal(tally.mock.callCount(), 1);
    assert.equal(results.filter(r => r.reward?.awarded).length, 1);
    assert.deepEqual([saved.lifetimeXp, saved.battlePoints, receipts.length], [xp, coins, 1]);

    // Two writers also get through to the ledger on a different fight.
    const pay = () => rewards.awardUserReward({ userId, action: 'matchup_call', sourceId: 'second', call: { correct: true } });
    const payments = await Promise.all([pay(), pay()]);
    assert.equal(retries, 1);
    assert.equal(payments.filter(p => p.duplicate).length, 1);
    assert.deepEqual([saved.lifetimeXp, saved.battlePoints, receipts.length], [2 * xp, 2 * coins, 2]);
});
