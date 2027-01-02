'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/clock-test';
const Bucket = require('../lib/models/RateLimitBucket');
const { consumeRateLimit, clearRateLimit } = require('../lib/distributed-rate-limit');

test('read limits rotate, spill instead of evicting a live bucket, and never catch writes', async t => {
    const calls = t.mock.method(Bucket, 'findOneAndUpdate', () => ({ lean: async () => ({ count: 1 }) }));
    const policy = { scope: 'name', identity: 'reader', max: 2, windowMs: 1000, now: new Date(0) };
    const take = extra => consumeRateLimit({ ...policy, ...extra });
    assert.deepEqual(await take(), { allowed: true, remaining: 1 });
    assert.deepEqual(await take(), { allowed: true, remaining: 0 });
    assert.deepEqual(await take(), { allowed: false, remaining: 0 });
    await clearRateLimit(policy);
    assert.equal((await take()).remaining, 1);
    assert.equal((await take({ now: new Date(1000) })).remaining, 1);
    const long = { scope: 'record-GET', windowMs: 60000, now: new Date(1000), max: 1 };
    await take(long);
    for (let i = 2; i < 20000; i++) await take({ now: new Date(1000), identity: String(i) });
    assert.equal(calls.mock.callCount(), 0);
    const spill = { ...long, identity: 'other' };
    await take(spill);
    assert.equal((await take(long)).allowed, false);
    await take({ ...spill, now: new Date(2000) });
    assert.equal(calls.mock.callCount(), 2);
    await take({ scope: 'game-record-GET', now: new Date(2000) });
    assert.equal(calls.mock.callCount(), 2);
    const writes = [
        'signup-attempt-ip', 'login-attempt-id', 'delete-account', 'account-password', 'admin-action',
        'player-update', 'backup', 'dare-net', 'beat-count', 'rivals', 'game-record-POST', 'record-POST',
        'next-open', 'next-guess', 'chat-vote', 'animal-vote', 'community-visit', 'unknown'
    ];
    for (const scope of writes) await take({ scope });
    assert.equal(calls.mock.callCount(), 2 + writes.length);
});

test('the clock and both account readers share a full document only on the current request', async t => {
    const { withClock, accountDay } = require('../server/player-clock');
    const auth = require('../lib/auth');
    const User = require('../lib/models/User');
    const id = String(new (require('mongoose').Types.ObjectId)());
    t.mock.method(auth, 'getAuthUser', () => ({ id }));
    t.mock.method(require('../lib/mongodb'), 'connectToDatabase', async () => {});
    let name = 'Otter', reads = 0;
    t.mock.method(User, 'findOneAndUpdate', (_, change, options) => {
        reads++;
        assert.equal(options.returnDocument, 'after');
        return { select: fields => ({ lean: async () => {
            assert.equal(fields, '+dareClock +recordBests');
            return name && { _id: id, username: name, gameDay: change.$max.gameDay, recordBests: { rare: 100 }, level: 5 };
        } }) };
    });
    t.mock.method(User, 'findById', () => assert.fail('second account query'));
    async function request() {
        const req = { headers: { 'x-clock': '-540' }, query: { action: 'game-record' } };
        await withClock(req.headers, () => accountDay(req, 'auth.js'));
        const [first, second] = await Promise.all([auth.requestAccount(req, id), auth.requestAccount(req, id)]);
        assert.equal(first, second);
        return first;
    }
    const first = await request();
    assert.ok(first instanceof User && !first.isNew);
    assert.equal(first.isSelected('password'), false);
    assert.equal(first.level, 5);
    assert.equal(first.recordBests.rare, 100);
    assert.equal(reads, 1);
    name = 'Heron';
    assert.equal((await request()).username, 'Heron');
    assert.equal(reads, 2);
    name = null;
    assert.equal(await request(), null);
    assert.equal(reads, 3);
});

test('the driver pings less often and still times out a silent monitor within a minute', async t => {
    const mongoose = require('mongoose');
    const db = require('../lib/mongodb');
    const previous = global.mongoose;
    t.after(() => { previous.conn = previous.promise = null; });
    let options;
    t.mock.method(mongoose, 'connect', async (_, opts) => {
        options = opts;
        throw new Error('no network in this test');
    });
    await assert.rejects(db.connectToDatabase(), /no network/);
    assert.equal(options.heartbeatFrequencyMS, 30000);
    assert.ok(options.connectTimeoutMS + options.heartbeatFrequencyMS <= 60000);
    assert.ok(options.socketTimeoutMS <= 60000 && options.serverSelectionTimeoutMS <= 60000);
});

test('the two shorter rankings preserve every field their readers use and leave the default intact', async t => {
    const { gzipSync } = require('node:zlib');
    t.mock.method(require('../lib/mongodb'), 'connectToDatabase', async () => {});
    const rankings = require('../api/rankings');
    const history = require('../lib/models/RankHistory');
    const animalName = require('../lib/canonical-animals').listAnimals()[0].name;
    let upvotes = 9;
    t.mock.method(require('../lib/models/Vote'), 'aggregate', async () => [{ _id: animalName, upvotes, downvotes: 3 }]);
    t.mock.method(require('../lib/models/Comment'), 'aggregate', async () => [{ _id: animalName, count: 15 }]);
    t.mock.method(require('../lib/models/BattleStats'), 'find', () => ({ lean: async () => [{
        animalName, battleRating: 1200, tournamentWins: 11, tournamentBattles: 16, comparisonCount: 72, tournamentsFirst: 4
    }] }));
    const yesterday = t.mock.method(history, 'findOne', async () => ({ rankings: [{ animalName, rank: 50 }] }));
    const writes = t.mock.method(history, 'findOneAndUpdate', async () => {});
    const read = async view => {
        const res = { setHeader() {}, getHeader() {}, status(code) { this.code = code; return this; }, json(body) { return body; } };
        const body = await rankings({ method: 'GET', headers: {}, query: { view } }, res);
        assert.equal(res.code, 200);
        return body;
    };
    const full = await read();
    assert.ok(full.data[0].animal.image && 'powerScore' in full.data[0]);
    const pick = (object, fields) => Object.fromEntries(fields.split(' ').map(k => [k, object[k]]));
    for (const [view, fields] of [
        ['votes', 'commentCount winRate totalFights tournamentWins tournamentBattles battleRating'],
        ['community', 'comparisonCount commentCount tournamentsFirst totalFights winRate trend totalVotes battleRating']
    ]) {
        const short = await read(view);
        assert.equal(short.count, full.count);
        assert.deepEqual(short.data, full.data.map(row => ({
            animal: pick(row.animal, view === 'votes' ? '_id name' : 'name'), ...pick(row, 'upvotes downvotes ' + fields)
        })));
        const size = answer => gzipSync(JSON.stringify(answer)).length;
        assert.ok(size(short) < size(full) / 2);
        t.diagnostic(view + ' gzip ' + size(short) + ' of ' + size(full));
    }
    assert.equal(yesterday.mock.callCount(), 2);
    assert.deepEqual(await read('unknown'), full);
    assert.equal(writes.mock.callCount(), 1);
    upvotes += 100;
    await read('votes');
    assert.equal(writes.mock.callCount(), 2);
});

test('the byte proof rejects unsafe targets and plays all scenes with checked game fixtures offline', async t => {
    const proof = require('../scripts/render/server-bytes.proof.cjs');
    assert.equal(proof.target('mongodb://localhost:27017/example-test?replicaSet=rs0'), 27017);
    for (const url of ['mongodb://localhost/example', 'mongodb://example.com/blank-test',
        'mongodb://localhost/example-test?directConnection=false', 'mongodb://localhost/example-test?proxyHost=elsewhere']) {
        assert.equal(proof.target(url), null);
    }
    t.mock.method(globalThis, 'fetch', proof.offline);
    const fixtures = await proof.games(Date.UTC(2027, 0, 2, 8));
    const { day, rounds, picks } = fixtures;
    assert.equal(picks.length, 7);
    assert.equal(rounds.length, 3);
    const records = require('../lib/game-rounds');
    const checked = await records.verify(rounds, day);
    assert.ok(checked.every(Boolean));
    assert.equal(new Set(checked.map(row => row.key)).size, 3);
    for (const confirmed of [true, false]) {
        let current, signed = false;
        const calls = {};
        const scene = async (name, run) => {
            current = calls[name] = [];
            await run();
        };
        const send = async (url, options = {}) => {
            if (options.method === 'HEAD') return new Response(null, { headers: { Date: new Date().toUTCString() } });
            const action = url.split('action=')[1]?.split('&')[0] || 'tally';
            current.push(action);
            if (action === 'signup') {
                signed = true;
                return Response.json({ data: { user: { username: JSON.parse(options.body).username } } });
            }
            if (action === 'name') return Response.json({ free: true });
            if (action === 'tally') assert.ok(options.body.split(' ').length <= 24);
            const data = {
                me: { user: signed ? { id: 'reader' } : null, token: signed ? 'test' : null },
                rare: { board: { day, place: 1, top: [{ mine: true }] } },
                'game-record': { kept: [0, 1, 2], refused: [], later: [] },
                extreme: confirmed ? { recorded: ['D' + day] } : {},
                record: { kept: ['D' + day] }, world: { finished: 1 }
            };
            return Response.json({ success: true, data: data[action] || {} });
        };
        await proof.play({ scene, send }, fixtures);
        assert.deepEqual(Object.keys(calls), ['guest-ja', 'signup-ja', 'account-ja', 'extreme-daily']);
        assert.equal(calls['guest-ja'].filter(action => action === 'tally').length, 3);
        assert.equal(calls['signup-ja'].filter(action => action === 'name').length, 1);
        assert.ok(calls['account-ja'].includes('game-record') && !calls['account-ja'].includes('rare-board'));
        assert.equal(calls['extreme-daily'].includes('record'), !confirmed);
    }
});

test('only a higher game best writes and its update also checks for a deleted account', async t => {
    const records = require('../lib/game-rounds');
    const Round = require('../lib/models/GameRound');
    const User = require('../lib/models/User');
    const player = { _id: 'reader', recordBests: { rare: 51, lion: 8 } };
    const exists = t.mock.method(User, 'exists', async () => true);
    const update = t.mock.method(User, 'findOneAndUpdate', () => ({ lean: async () => player }));
    const remove = t.mock.method(Round, 'deleteMany', async () => {});
    await records.save(player, [], Date.now(), { rare: 51, lion: 7 });
    assert.equal(update.mock.callCount(), 0);
    assert.equal(exists.mock.callCount(), 1);
    await records.save(player, [], Date.now(), { rare: 52, lion: 8 });
    assert.equal(exists.mock.callCount(), 1);
    assert.deepEqual(update.mock.calls[0].arguments[1], { $max: { 'recordBests.rare': 52 } });
    assert.equal(remove.mock.callCount(), 0);
    update.mock.mockImplementation(() => ({ lean: async () => null }));
    assert.equal(await records.save(player, [], Date.now(), { rare: 53 }), null);
    assert.deepEqual(remove.mock.calls[0].arguments, [{ u: player._id }]);
});
