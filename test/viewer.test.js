'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET ||= 'viewer-tests-only';
const { Types } = require('mongoose');
const sift = require('sift').default;
const { accountIndex, joinOldEvents, historyHeading } = require('../lib/event-accounts');
const { applyEventViewFilters } = require('../lib/event-view-filters');
const { deleteAccount } = require('../lib/account-deletion');
const { manageCopy, tally } = require('../lib/account-copy');
const { HELD } = require('../astro/src/lib/held.mjs');
const model = name => require('../lib/models/' + name);
const User = model('User'), Activity = model('SiteActivity'), Deleted = model('DeletedAccount');
const change = (oldUsername, newUsername, ms) => ({ oldUsername, newUsername, changedAt: new Date(ms) });
const a = { _id: 'a', username: 'River', createdAt: new Date(1), startedAs: 'trainer_1234', displayName: 'Chat Alias',
    usernameChanges: [change('trainer_1234', 'Lake', 10), change('Lake', 'Rain', 20)],
    nameHistory: [change('Lake', 'Rain', 20), change('Rain', 'River', 30)] };
const b = { _id: 'b', username: 'Lake', createdAt: new Date(15) };
const event = (username, at, eventType = 'login') => ({ username, occurredAt: new Date(at), eventType });
const index = accountIndex([a, b]);

test('only certain stretches match, including machine handles, chat aliases, gaps and overlap', () => {
    for (const [name, at, expected, type] of [
        ['trainer_1234', 0], ['trainer_1234', 5, a], ['trainer_1234', 10], ['Lake', 10, a],
        ['LAKE', 16], ['Lake', 20, b], ['Rain', 21, a], ['River', 29], ['River', 30, a],
        ['Chat Alias', 5], ['Chat Alias', 5, a, 'chat_reply'], ['Anonymous', 5]
    ]) {
        const row = event(name, at, type);
        assert.equal(index.match(row), expected);
        for (const user of [a, b]) assert.equal(sift(index.query(user))(row), user === expected);
    }
    assert.equal(accountIndex([a, { ...b, displayName: a.displayName }]).match(event(a.displayName, 18, 'chat_message')), undefined);
    const gap = accountIndex([{ ...a, usernameChanges: [change('Sky', 'Fog', 11)], nameHistory: [change('Rain', 'River', 30)] }]);
    for (const name of ['trainer_1234', 'Sky', 'Fog', 'Rain']) assert.equal(gap.match(event(name, name === 'Sky' ? 7 : 15)), undefined);
    assert.equal(gap.match(event('River', 31))._id, 'a');
    assert.equal(index.lookup('Lake').user, b);
    assert.equal(index.lookup('Lake').others[0], a);
    assert.equal(historyHeading(a, []).startedAs, 'trainer_1234');
});

test('account and exclusion filters follow IDs even when a new player takes the name', () => {
    const query = {};
    applyEventViewFilters(query, { account: 'Rain', exclude: 'Lake', audience: 'accounts' }, 'Owner', index);
    assert.ok(sift(query)({ accountId: 'a', username: 'Lake' }));
    assert.ok(!sift(query)({ accountId: 'b', username: 'Lake' }));
    assert.ok(sift(query)(event('Lake', 11)));
    assert.ok(!sift(query)(event('Lake', 16)));
    assert.ok(!sift(query)(event('Lake', 35)));
});

test('dry run agrees with bounded writes, never updates timestamps or existing assignments, then has nothing to do', async t => {
    const rows = Array.from({ length: 2001 }, (_, _id) => ({ _id, ...event('Rain', 22) }));
    rows.push(event('Lake', 16), event('Unlisted', 12), event('Anonymous', 8), { ...event('Rain', 22), accountId: 'b' });
    const sizes = [];
    t.mock.method(Activity.collection, 'bulkWrite', async ops => {
        sizes.push(ops.length);
        for (const { updateOne: op } of ops) {
            const row = rows[op.filter._id];
            assert.ok(sift(op.filter)(row));
            assert.deepEqual(op.update, { $set: { accountId: 'a' } });
            row.accountId = 'a';
            assert.ok(!sift(op.filter)(row));
        }
        return { modifiedCount: ops.length };
    });
    const dry = await joinOldEvents(false, index, rows);
    assert.deepEqual([dry.joinable, dry.accounts, dry.open, dry.unknownNames, dry.unknownEvents], [2001, 1, 2, 1, 1]);
    assert.deepEqual(sizes, []);
    const first = await joinOldEvents(true, index, rows);
    const last = await joinOldEvents(true, index, rows);
    assert.equal(first.joined + last.joined, dry.joinable);
    assert.equal(last.more, false);
    assert.equal((await joinOldEvents(true, index, rows)).joined, 0);
    assert.deepEqual(sizes, [2000, 1]);
    assert.equal(rows.at(-1).accountId, 'b');
});

test('deletion makes a complete copy first, retries reuse it, TTL is exact and the tally is anonymous', async t => {
    const id = new Types.ObjectId();
    const user = { _id: id, username: 'River', createdAt: new Date('2026-01-15T12:34Z'), level: 5,
        authProviders: [{ provider: 'google' }], economy: { extreme: { played: 2 }, rounds: { played: 1 } } };
    const state = {};
    t.mock.method(User, 'findById', async () => user);
    t.mock.method(User, 'find', async filter => filter.movedTo ? [] : [user]);
    t.mock.method(User.collection, 'findOne', async () => user);
    t.mock.method(Deleted, 'find', async () => []);
    t.mock.method(Deleted, 'findById', () => ({ lean: async () => state.copy }));
    t.mock.method(Deleted, 'findOneAndUpdate', (filter, update) => ({ lean: async () => {
        state.copy = { ...update.$setOnInsert, _id: filter._id };
        return state.copy;
    } }));
    t.mock.method(model('AccountTally'), 'updateOne', async (filter, update) => {
        assert.equal(filter._id, state.copy.tallyId);
        state.numbers = update.$setOnInsert;
    });
    for (const key of ['XpClaim', 'RewardClaim', 'ExtremeFinish', 'ExtremeRound', 'GameRound', 'TonRun']) {
        t.mock.method(model(key), 'find', () => ({ lean: async () => [{ d: 1 }] }));
    }
    for (const key of ['ChatMessage', 'Comment']) t.mock.method(model(key), 'find', async () => []);
    t.mock.method(model('HeldMonth'), 'findById', month => ({ lean: async () => ({ _id: month, holders: { ostrich: [String(id), 3, 5], emu: ['else', 1, 6] } }) }));
    for (const key of ['Comment', 'ChatMessage', 'User', 'Notice', 'OwnRound', 'WeekWinner', 'HeldMonth']) t.mock.method(model(key), 'updateMany', async () => ({}));
    for (const key of ['PlayerNumbers', 'SaveBackup']) t.mock.method(model(key), key === 'PlayerNumbers' ? 'updateOne' : 'deleteOne', async () => ({}));
    for (const key of ['Notice', 'Vote', 'MatchupVoteBallot', 'XpClaim', 'RewardClaim', 'SundayMail', 'ExtremeFinish', 'RareFinish', 'ExtremeRound', 'GameRound', 'TonRun', 'LeagueMember', 'TournamentSubmission', 'Presence']) {
        t.mock.method(model(key), 'deleteMany', async () => {
            assert.ok(state.copy && state.numbers);
            if (key === 'LeagueMember' && !state.failed) { state.failed = true; throw new Error('retry'); }
            return {};
        });
    }
    t.mock.method(Activity, 'updateMany', async (filter, update) => {
        assert.equal(update.$set.accountId, id);
        state.expiry = update.$set.expiresAt;
    });
    t.mock.method(User, 'deleteOne', async () => { state.gone = true; });
    await assert.rejects(deleteAccount(id, { copy: true }), /retry/);
    assert.ok(!state.gone);
    const before = state.copy;
    await deleteAccount(id, { copy: true });
    assert.ok(state.gone);
    assert.equal(before, state.copy);
    assert.equal(before.user, user);
    assert.equal(before.by, 'person');
    assert.equal(before.expiresAt - before.deletedAt, 30 * 86400000);
    assert.equal(before.expiresAt, state.expiry);
    for (const key of ['xp', 'rewards', 'finishes', 'rounds', 'games', 'tonRuns']) assert.equal(before[key].length, 1);
    assert.deepEqual(before.held.map(({ slug, hp, when }) => [slug, hp, when]), HELD ? [['ostrich', 3, 5]] : [], 'the animals they hold, and nobody else\'s');
    for (const Model of [Deleted, Activity]) assert.ok(Model.schema.indexes().some(([fields, opts]) => fields.expiresAt === 1 && opts.expireAfterSeconds === 0));
    assert.deepEqual(tally({ ...before, deletedAt: new Date('2026-12-27T20:15Z') }),
        { joined: 20260115, left: 20261227, method: 1, level: 5, rounds: 3, days: 2 });
});

for (const conflict of ['none', 'name', 'email', 'race', 'purge']) test('manage a private copy · ' + conflict, async t => {
    const id = new Types.ObjectId();
    const user = { _id: id, username: 'River', level: 4, economy: { extreme: { played: 2 } }, authProviders: [] };
    const copy = { _id: id, user, rewards: [{ _id: 1 }], rounds: [{ _id: 2 }], games: [{ _id: 3 }], tonRuns: [{ _id: 4 }], xp: [], finishes: [], expiresAt: new Date(Date.now() + 50000) };
    const writes = [];
    t.mock.method(Deleted, 'findOne', filter => ({ lean: async () => sift(filter)(copy) ? copy : null }));
    t.mock.method(Deleted, 'updateOne', async () => ({ matchedCount: 1 }));
    t.mock.method(User, 'exists', async filter => {
        if (filter._id && !filter.username) return false;
        if (conflict === 'email' && filter.$or?.[0] && 'email' in filter.$or[0]) return true;
        return conflict === 'name' && Boolean(filter.username?.test('River'));
    });
    for (const name of ['RewardClaim', 'ExtremeRound', 'GameRound', 'TonRun']) t.mock.method(model(name).collection, 'bulkWrite', async () => writes.push(name));
    for (const name of ['RewardClaim', 'ExtremeRound', 'GameRound', 'TonRun']) t.mock.method(model(name), 'deleteMany', async filter => {
        assert.equal(String(filter.u || filter.userId), String(id));
        writes.push('undo ' + name);
    });
    t.mock.method(User.collection, 'insertOne', async doc => {
        assert.equal(doc._id, id);
        if (conflict === 'race') throw Object.assign(new Error('duplicate'), { code: 11000 });
        assert.equal(doc.economy.extreme.played, 2);
        writes.push('user');
    });
    t.mock.method(Activity, 'updateMany', async (filter, update) => {
        assert.deepEqual(filter, { accountId: id });
        assert.deepEqual(update, { $unset: { expiresAt: 1 } });
        writes.push('events');
    });
    t.mock.method(Activity, 'deleteMany', async filter => {
        assert.equal(filter.expiresAt, copy.expiresAt);
        writes.push('purge');
    });
    for (const name of ['DeletedAccount', 'AccountTally']) t.mock.method(model(name), 'deleteOne', async () => writes.push(name));
    const body = { accountId: String(id), op: conflict === 'purge' ? 'purge' : 'restore' };
    let result = await manageCopy(body);
    if (conflict === 'purge') return assert.deepEqual(writes, ['purge', 'DeletedAccount']);
    if (conflict === 'race') {
        assert.equal(result.status, 409);
        return assert.deepEqual(writes, ['RewardClaim', 'ExtremeRound', 'GameRound', 'TonRun', 'undo RewardClaim', 'undo ExtremeRound', 'undo GameRound', 'undo TonRun']);
    }
    if (conflict !== 'none') {
        assert.equal(result.status, 409);
        assert.ok(result.suggestion);
        assert.deepEqual(writes, []);
        if (conflict === 'email') return;
        result = await manageCopy({ ...body, username: result.suggestion });
        assert.equal(user.nameHistory[0].oldUsername, 'River');
    }
    assert.match(result.message, /Comments, messages and votes/);
    assert.deepEqual(writes, ['RewardClaim', 'ExtremeRound', 'GameRound', 'TonRun', 'user', 'events', 'AccountTally', 'DeletedAccount']);
    copy.expiresAt = new Date(0);
    assert.equal((await manageCopy(body)).status, 404);
});
