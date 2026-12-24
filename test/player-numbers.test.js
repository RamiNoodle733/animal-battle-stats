'use strict';

// "Player 37" (lib/player-numbers.js), with one document in place of the database. scripts/extreme-world.proof.cjs does the
// same against a real MongoDB, with a hundred and twenty people finishing at once.

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET ||= 'test-secret-that-is-long-enough-for-hmac-verification';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/numbers-test';

const PlayerNumbers = require('../lib/models/PlayerNumbers');
const RewardClaim = require('../lib/models/RewardClaim');
const User = require('../lib/models/User');
const { MOST, forgetNumber, giveNumber, playerNumbers } = require('../lib/player-numbers');

// people: { name: { role, first } }, by id. claims: ids in the order their first finished day was saved.
async function withPlayers({ people, claims = [], list = null }, work) {
    const store = { list: list && [...list], made: 0 };
    const user = (id) => (people[id] ? { _id: id, username: id, role: people[id].role, economy: { extreme: { first: people[id].first ?? null } } } : null);
    const query = (answer) => ({ select: () => query(answer), lean: async () => answer() });
    const swaps = [
        [PlayerNumbers, 'findById', () => query(() => store.list && { players: [...store.list] })],
        [PlayerNumbers, 'create', async ({ players }) => {
            store.made += 1;
            if (store.list) throw Object.assign(new Error('taken'), { code: 11000 });
            store.list = [...players];
        }],
        [PlayerNumbers, 'updateOne', async (filter, change) => {
            if (change.$set) { store.list[store.list.indexOf(filter.players)] = null; return; }
            // What the database checks in the same step as it adds somebody.
            assert.deepEqual(Object.keys(filter), ['_id', 'players', `players.${MOST - 1}`]);
            if (!store.list.includes(filter.players.$ne) && store.list.length < MOST) store.list.push(change.$push.players);
        }],
        [RewardClaim, 'aggregate', async ([{ $match }]) => { assert.deepEqual($match, { action: 'extreme_diff' }); return claims.map((_id) => ({ _id })); }],
        [User, 'find', ({ _id: { $in } }) => query(() => $in.map(user).filter(Boolean))],
        [User, 'findById', (id) => query(() => user(id))]
    ].map(([model, name, stand]) => { const before = model[name]; model[name] = stand; return () => { model[name] = before; }; });
    try { return await work(store); } finally { for (const back of swaps) back(); }
}
const played = (names, first = 2) => Object.fromEntries(names.map((name) => [name, { first }]));

test('whoever finished before there were numbers comes first, in that order, without staff', async () => {
    const people = { ...played(['ana', 'bo', 'cleo']), boss: { role: 'admin', first: 0 } };
    await withPlayers({ people, claims: ['bo', 'boss', 'deleted', 'ana', 'cleo'] }, async (store) => {
        // Two people open the game at the same moment, and the list is made once.
        const [one, two] = await Promise.all([playerNumbers(), playerNumbers()]);
        assert.deepEqual([one.next, two.next], [4, 4]);
        assert.deepEqual(['bo', 'ana', 'cleo', 'boss', 'deleted', null].map(one.of), [1, 2, 3, null, null, null]);
        assert.equal(await giveNumber('ana'), 2, 'nobody gets a second number');
        assert.equal(store.list.length, 3);
    });
});

test('finishing a day with an account gives the next number, once', async () => {
    await withPlayers({ people: { ...played(['ana', 'bo']), new: {}, boss: { role: 'moderator', first: 1 } }, list: ['ana'] }, async (store) => {
        assert.equal(await giveNumber('bo'), 2);
        assert.equal(await giveNumber('bo'), 2);
        assert.equal(await giveNumber('new'), null, 'an account that never finished a day');
        assert.equal(await giveNumber('boss'), null, 'staff leave the numbers to everybody else');
        assert.equal(await giveNumber('nobody'), null);
        assert.deepEqual(store.list, ['ana', 'bo']);
    });
});

test('the hundredth is the last one, and a deleted account’s number is never given again', async () => {
    const names = Array.from({ length: MOST - 1 }, (_, index) => `p${index + 1}`);
    await withPlayers({ people: played([...names, 'last', 'late']), list: names }, async (store) => {
        await forgetNumber('p37');
        const { next, of } = await playerNumbers();
        assert.deepEqual([next, of('p36'), of('p37'), of('p38')], [MOST, 36, null, 38]);
        assert.equal(await giveNumber('last'), MOST);
        assert.equal(await giveNumber('late'), null);
        assert.equal((await playerNumbers()).next, null);
        assert.equal(store.list.length, MOST);
        assert.equal(await giveNumber('p38'), 38, 'everybody else keeps theirs');
    });
});
