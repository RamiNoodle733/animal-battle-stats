'use strict';

// Only two fresh local databases. The caller supplies the first one's name.
// Generate ephemeral keys in memory and use the real HTTP writer and restore.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const { once } = require('node:events');
const { pipeline } = require('node:stream/promises');
const { MongoClient, ObjectId, Decimal128, Long, Double, Binary } = require('mongodb');
const { backupRoute } = require('../lib/backup');
const { generate } = require('./backup/make-keys.cjs');
const { restore } = require('./backup/restore.cjs');
const { compare } = require('./backup/check.cjs');

async function seed(db) {
    const users = await db.createCollection('users');
    await users.createIndex({ username: 1 }, { unique: true });
    await users.createIndex({ level: -1, 'stats.best': 1 }, { sparse: true });
    const ids = Array.from({ length: 20 }, () => new ObjectId());
    await users.insertMany(ids.map((_id, i) => ({
        _id, username: 'fixture' + i, createdAt: new Date(), level: i + 1,
        stats: { best: new Double(i), cards: [{ owned: true }, { owned: false }], nested: [null, {}] }
    })));
    const claims = await db.createCollection('claims', { validator: { amount: { $type: 'decimal' } } });
    await claims.createIndex({ player: 1, at: -1 }, { partialFilterExpression: { used: true } });
    await claims.insertMany(ids.map((player, i) => ({
        player, amount: Decimal128.fromString('123.4500'), at: new Date(), used: i % 2 === 0,
        sequence: Long.fromNumber(i), payload: new Binary(crypto.randomBytes(200 * 1024))
    })));
    const events = await db.createCollection('events');
    await events.createIndex({ at: 1 }, { expireAfterSeconds: 86400 });
    for (let batch = 0; batch < 30; batch++) {
        await events.insertMany(Array.from({ length: 1000 }, (_, i) => ({
            n: batch * 1000 + i, at: new Date(), player: ids[i % ids.length], nested: { list: [], data: {} }
        })));
    }
    await db.createCollection('empty');
}

async function proof(uri) {
    if (!/^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?\/[a-zA-Z0-9_-]+-test$/.test(uri)) throw new Error();
    const source = uri + '?directConnection=true';
    const target = uri.replace(/\/[^/]+$/, '/abs-restore-' + crypto.randomUUID() + '-test') + '?directConnection=true';
    const client = new MongoClient(source, { serverSelectionTimeoutMS: 5000 });
    const db = client.db();
    const other = client.db(new URL(target).pathname.slice(1));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-proof-'));
    const secret = crypto.randomBytes(32).toString('hex');
    const { publicKeys, privateKeys } = generate();
    const route = backupRoute({ publicKeys, connect: async () => db, limit: async () => ({ allowed: true }), save: async () => {} });
    const server = http.createServer((req, res) => route(req, res, () => res.writeHead(404).end(), secret));
    let created = false, timer;
    try {
        if (await db.listCollections().hasNext() || await other.listCollections().hasNext()) throw new Error();
        created = true;
        await seed(db);
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        const file = path.join(dir, 'copy.abs');
        const baseline = process.memoryUsage.rss();
        let peak = baseline;
        const sample = () => { peak = Math.max(peak, process.memoryUsage.rss()); };
        timer = setInterval(sample, 10);
        const seconds = Math.floor(Date.now() / 1000);
        const signature = crypto.createHmac('sha256', secret).update('abs-backup:' + seconds).digest('hex');
        const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/backup-stream', {
            headers: { 'x-abs-backup': seconds + '.' + signature }
        });
        if (!response.ok) throw new Error();
        await pipeline(response.body, fs.createWriteStream(file, { flags: 'wx' }));
        sample();
        clearInterval(timer);
        const extra = peak - baseline;
        if (extra >= 120 * 1024 * 1024) throw new Error('memory');
        const verified = await restore(privateKeys, file, target);
        const before = await compare(db, verified);
        const after = await compare(other, verified);
        if (before.join() !== after.join()) throw new Error();
        console.log('collections rows accounts indexes extra_bytes\n' + [...after, extra].join(' '));
    } finally {
        clearInterval(timer);
        server.closeAllConnections();
        if (server.listening) await new Promise(resolve => server.close(resolve));
        try {
            if (created) {
                for (const database of [db, other]) {
                    for (const name of ['users', 'claims', 'events', 'empty']) await database.collection(name).drop();
                }
            }
        } finally {
            await client.close();
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }
}

proof(process.argv[2]).catch(error => {
    console.error(error.message === 'memory' ? 'Memory limit exceeded.' : 'Proof failed. Use a fresh, empty local database ending in -test.');
    process.exitCode = 1;
});
