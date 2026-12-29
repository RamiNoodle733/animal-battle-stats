'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { buildAtomicVotePipeline } = require('../lib/atomic-vote');

test('explicit votes atomically add one side and remove the other', () => {
    const userId = 'user-object-id';
    const up = buildAtomicVotePipeline({ userId, vote: 'up' });
    assert.deepEqual(up, [{ $set: {
        upvotes: { $setUnion: [{ $ifNull: ['$upvotes', []] }, [userId]] },
        downvotes: { $setDifference: [{ $ifNull: ['$downvotes', []] }, [userId]] }
    } }]);

    const down = buildAtomicVotePipeline({ userId, vote: 'down' });
    assert.ok(down[0].$set.downvotes.$setUnion);
    assert.ok(down[0].$set.upvotes.$setDifference);
});

test('clear removes both votes and toggle uses one database expression', () => {
    const userId = 'user-object-id';
    const clear = buildAtomicVotePipeline({ userId, vote: 'clear' });
    assert.ok(clear[0].$set.upvotes.$setDifference);
    assert.ok(clear[0].$set.downvotes.$setDifference);

    const toggle = buildAtomicVotePipeline({ userId, vote: 'up', toggle: true });
    assert.ok(toggle[0].$set.upvotes.$cond);
    assert.ok(toggle[0].$set.downvotes.$setDifference);
});

test('invalid atomic votes fail closed', () => {
    assert.throws(() => buildAtomicVotePipeline({ userId: 'user', vote: 'sideways' }), /valid user and vote/);
    assert.throws(() => buildAtomicVotePipeline({ vote: 'up' }), /valid user and vote/);
});

test('the vote page sends the explicit side with the player clock and reads both server totals', async (t) => {
    const { castVote, callFight } = await import('../astro/src/scripts/votes.js');
    globalThis.window = { ABS_USER: { id: 'p1' } };
    t.after(() => { delete globalThis.window; });
    const posted = [];
    t.mock.method(globalThis, 'fetch', async (url, { method, headers, body }) => {
        assert.equal(method, 'POST');
        assert.equal(headers['X-Clock'], String(new Date().getTimezoneOffset()));
        posted.push([url, JSON.parse(body)]);
        return Response.json({ success: true, data: url === '/api/votes'
            ? { upvotes: 3, downvotes: 5, userVote: 'down' } : { animal1Votes: 5, animal2Votes: 3 },
        duplicate: true, reward: null });
    });
    const rank = await castVote('a1', 'Orca', 'down', { up: 4, down: 4, mine: 'up' });
    assert.deepEqual(rank.entry, { up: 3, down: 5, mine: 'down' });
    const fight = await callFight('Orca', 'Tiger', 'Tiger');
    assert.equal(fight.duplicate, true);
    assert.equal(fight.reward, null);
    assert.deepEqual(fight.data, { animal1Votes: 5, animal2Votes: 3 });
    assert.deepEqual(posted, [
        ['/api/votes', { animalId: 'a1', voteType: 'down' }],
        ['/api/battles?action=matchup_votes', { animal1: 'Orca', animal2: 'Tiger', votedFor: 'Tiger' }]
    ]);
});
