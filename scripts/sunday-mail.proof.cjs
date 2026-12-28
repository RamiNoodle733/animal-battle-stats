'use strict';

// Use an empty local replica-set database. The mail endpoint is loopback only.
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?\/[\w-]+-test(?:\?replicaSet=[\w-]+)?$/.test(uri)) {
    console.error('Supply a fresh local replica-set database ending in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.UNSUBSCRIBE_SECRET = randomBytes(32).toString('hex');
process.env.ABS_EDGE_SECRET = randomBytes(32).toString('hex');
delete process.env.EMAIL_WEBHOOK_TOKEN;
delete process.env.AUTH_EMAIL_WEBHOOK_URL;
const received = new Map();
let step = 'connect', app;
const provider = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const mail = JSON.parse(Buffer.concat(chunks));
    const key = req.headers['idempotency-key'];
    received.set(key, (received.get(key) || 0) + 1);
    res.writeHead(mail.to === 'place10@example.org' ? 503 : 200).end('{}');
});

async function proof() {
    await mongoose.connect(uri, { directConnection: true, serverSelectionTimeoutMS: 5000 });
    assert.match(mongoose.connection.name, /-test$/);
    assert.equal((await mongoose.connection.db.listCollections().toArray()).length, 0);
    provider.listen(0, '127.0.0.1');
    await once(provider, 'listening');
    process.env.EMAIL_WEBHOOK_URL = 'http://127.0.0.1:' + provider.address().port;
    const config = require('../data/sunday-mail.json');
    const { run } = require('../lib/sunday-mail');
    const { handle } = require('../server/standalone');
    const { sign } = require('../edge/mail.mjs');
    const User = require('../lib/models/User');
    const Reward = require('../lib/models/RewardClaim');
    const Mail = require('../lib/models/SundayMail');
    const { weekOf, weekEnd } = require('../astro/src/lib/week.mjs');
    const n = Math.max(1, weekOf(Date.now()));
    const now = weekEnd(n) + 7.5 * 3600000; // the first run is seven hours after the week closes
    const real = Date.now;
    step = 'seed accounts';
    for (const model of [User, Reward, Mail]) await model.init();
    const users = Array.from({ length: 12 }, (_, i) => {
        const score = { n, xp: 600 - 10 * i, at: new Date(weekEnd(n) - 5000) };
        return { _id: new mongoose.Types.ObjectId(), username: 'Sample' + i, email: 'place' + i + '@example.org',
            emailVerified: true, emailNotifications: { enabled: true, sundayPlace: true },
            week: score, displayName: 'Sample' + i };
    });
    await User.collection.insertMany(users);
    await Reward.insertMany(users.map((user, i) => ({ claimKey: 'sample:' + user._id, userId: user._id, action: i === 11 ? 'daily_login' : 'extreme_diff',
        appliedAt: new Date(weekEnd(n) - 5000), xpAwarded: 10, bpAwarded: 0 })));
    step = 'rollover';
    await require('../lib/rewards').claimBeat(users[0]._id, [2], now);
    const rolled = await User.findById(users[0]._id).lean();
    assert.equal(rolled.previousWeek.xp, 600);
    assert.equal(rolled.week.n, n + 1);
    app = http.createServer(handle);
    app.listen(0, '127.0.0.1');
    await once(app, 'listening');
    async function post() {
        const response = await fetch('http://127.0.0.1:' + app.address().port + '/api/sunday-mail', {
            method: 'POST', redirect: 'manual', headers: { 'x-abs-mail': await sign(process.env.ABS_EDGE_SECRET) }
        });
        assert.equal(response.status, 200);
        return response.json();
    }
    try {
        Date.now = () => now;
        step = 'disabled';
        config.on = false;
        assert.deepEqual(await post(), { off: true, would: 11 });
        await Reward.updateOne({ userId: users[11]._id }, { $set: { action: 'extreme_diff' } });
        assert.deepEqual(await post(), { off: true, would: 12 });
        assert.equal(received.size, 0);
        config.on = true;
        step = 'interruption';
        await assert.rejects(run({ wait: async () => {
            if (received.size === 6) throw new Error('stop halfway');
        } }), /stop halfway/);
        assert.equal(await Mail.countDocuments({ state: 'sent' }), 6);
        step = 'simultaneous calls and retry';
        await Promise.all([post(), post()]);
        await post();
        assert.deepEqual(await post(), { sent: 0, left: 0 });
        assert.equal(received.size, 12);
        for (const [i, user] of users.entries()) assert.equal(received.get('place-' + n + ':' + user._id), i === 10 ? 2 : 1);
        assert.equal(await Mail.countDocuments({ state: 'sent' }), 11);
        assert.equal(await Mail.countDocuments({ state: 'failed', attempts: 2 }), 1);
        step = 'account deletion';
        await require('../lib/account-deletion').deleteAccount(users[0]._id);
        assert.equal(await Mail.countDocuments({ userId: users[0]._id }), 0);
        assert.equal(await Mail.countDocuments({}), 11);
        console.log('Sunday mail proof passed.');
    } finally {
        Date.now = real;
    }
}

proof().catch(() => {
    console.error('Sunday mail proof failed at ' + step + '. Use an empty local replica-set database ending in -test.');
    process.exitCode = 1;
}).finally(async () => {
    for (const server of [app, provider]) { server?.closeAllConnections(); server?.close(); }
    await mongoose.disconnect();
    process.exit(); // something the server does on the side may still hold the process open
});
