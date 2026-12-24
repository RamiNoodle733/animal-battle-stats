'use strict';

// A call in Who Would Win? (POST /api/battles?action=matchup_votes): the same pay and the same card, right or wrong.
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';

const auth = require('../lib/auth');
const MatchupVote = require('../lib/models/MatchupVote');
const MatchupVoteBallot = require('../lib/models/MatchupVoteBallot');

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

test('a wrong call brings what a right one brings, and the card of the animal that was backed', async () => {
    const asked = [];
    const stubs = {
        '../lib/mongodb': { connectToDatabase: async () => {} },
        '../lib/distributed-rate-limit': { enforceRateLimit: async () => true, requestIdentity: (_req, id) => `user:${id}` },
        '../lib/site-events': { recordSiteEvent: async () => {} },
        '../lib/rewards': {
            awardUserReward: async ({ action, call }) => { asked.push(['pay', action, call.correct]); return { awarded: true, coins: 25 }; },
            grantCard: async (_id, name, from) => { asked.push(['card', name, from]); return { added: true, card: { slug: name.toLowerCase().replace(/ /g, '-'), name, tier: 'S' } }; }
        }
    };
    const apiPath = require.resolve('../api/battles');
    const before = new Map();
    for (const [file, exports] of Object.entries(stubs)) {
        const id = require.resolve(file);
        before.set(id, require.cache[id]);
        require.cache[id] = { id, filename: id, loaded: true, exports };
    }
    const originals = [MatchupVoteBallot.create, MatchupVote.findOneAndUpdate];
    MatchupVoteBallot.create = async (value) => value;
    MatchupVote.findOneAndUpdate = async () => ({ animal1Name: 'African Elephant', animal2Name: 'Honey Badger', animal1Votes: 1, animal2Votes: 0, totalVotes: 1 });
    delete require.cache[apiPath];
    try {
        const handler = require('../api/battles');
        const token = auth.signToken({ userId: '507f1f77bcf86cd799439011', username: 'TestFox' });
        const answers = [];
        for (const votedFor of ['African Elephant', 'Honey Badger']) {
            const res = response();
            await handler({ method: 'POST', query: { action: 'matchup_votes' }, headers: { authorization: `Bearer ${token}` }, body: { animal1: 'African Elephant', animal2: 'Honey Badger', votedFor } }, res);
            assert.equal(res.code, 200);
            answers.push(res.body);
        }
        assert.deepEqual(answers.map(({ call }) => [call.winner, call.correct]), [['African Elephant', true], ['African Elephant', false]]);
        assert.deepEqual(answers.map(({ reward }) => reward.coins), [25, 25]);
        assert.deepEqual(answers.map(({ card }) => [card.name, card.from]), [['African Elephant', 'call'], ['Honey Badger', 'call']]);
        assert.deepEqual(asked, [['pay', 'matchup_call', true], ['card', 'African Elephant', 'call'], ['pay', 'matchup_call', false], ['card', 'Honey Badger', 'call']]);
    } finally {
        [MatchupVoteBallot.create, MatchupVote.findOneAndUpdate] = originals;
        delete require.cache[apiPath];
        for (const [id, entry] of before) { if (entry) require.cache[id] = entry; else delete require.cache[id]; }
    }
});
