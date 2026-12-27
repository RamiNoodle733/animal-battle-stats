'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const { isDeepStrictEqual } = require('node:util');
const { createHash } = require('node:crypto');
const { BSON, MongoClient } = require('mongodb');
const User = require('../../lib/models/User');
const { rawCursor } = require('../../lib/backup');
const { download } = require('./get.cjs');
const { restore } = require('./restore.cjs');

function check(ok) {
    if (!ok) throw new Error('check');
}

function normalized(index) {
    const { ns, ...rest } = index;
    return { ...rest, key: Object.entries(index.key) };
}

async function compare(db, { manifest, catalog }) {
    const actual = (await db.listCollections().toArray()).filter(c => !c.name.startsWith('system.'));
    check(actual.length === catalog.size && catalog.has(User.collection.name));
    let accounts = 0, rows = 0, indexes = 0;
    for (const expected of manifest.collections) {
        const { name, options, kind, indexes: definitions } = catalog.get(expected.name);
        const info = actual.find(c => c.name === name);
        check(info && info.type === kind && isDeepStrictEqual(info.options || {}, options));
        if (kind === 'view') continue;
        const collection = db.collection(name);
        const found = await collection.listIndexes().toArray();
        check(found.length === definitions.length);
        for (const index of definitions) {
            check(found.some(i => isDeepStrictEqual(normalized(i), normalized(index))));
            indexes++;
        }
        const hash = createHash('sha256');
        let count = 0;
        for await (const raw of rawCursor(collection, options)) {
            hash.update(raw);
            count++;
            if (name === User.collection.name) {
                const account = User.hydrate(BSON.deserialize(raw));
                check(account._id && account.username && !account.$errors);
                accounts++;
            }
        }
        check(count === expected.rows && hash.digest('hex') === expected.sha256);
        rows += count;
    }
    return [actual.length, rows, accounts, indexes];
}

async function freePort() {
    const server = net.createServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address();
    await new Promise(resolve => server.close(resolve));
    return port;
}

async function local(program, dir, work) {
    const port = await freePort();
    const uri = 'mongodb://127.0.0.1:' + port + '/abs-check-test?directConnection=true';
    const child = spawn(program, ['--dbpath', dir, '--bind_ip', '127.0.0.1', '--port', String(port),
        '--setParameter', 'ttlMonitorEnabled=false', '--wiredTigerCacheSizeGB', '0.25',
        ...(process.platform === 'win32' ? [] : ['--nounixsocket'])],
    { windowsHide: true, stdio: 'ignore', cwd: dir });
    const stopped = new Promise(resolve => child.once('close', resolve));
    let failed = false;
    child.once('error', () => { failed = true; });
    let client;
    try {
        const until = Date.now() + 60000;
        while (Date.now() < until && !failed && child.exitCode === null) {
            const probe = new MongoClient(uri, { serverSelectionTimeoutMS: 750 });
            try {
                const status = await probe.db('admin').command({ serverStatus: 1 });
                if (status.pid === child.pid) {
                    client = probe;
                    break;
                }
            } catch { /* mongod is starting */ }
            await probe.close();
            await sleep(200);
        }
        check(client);
        return await work(uri, client.db());
    } finally {
        if (client) {
            await client.db('admin').command({ shutdown: 1, force: true }, { timeoutMS: 4000 }).catch(() => {});
            await client.close().catch(() => {});
        }
        if (child.pid && child.exitCode === null) {
            child.kill();
            await Promise.race([stopped, sleep(5000, null, { ref: false })]);
            if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
        }
        await stopped;
    }
}

async function checkNewest(keyFile, program) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-check-'));
    try {
        const copy = await download(keyFile, root);
        const age = Date.now() - copy.made;
        check(age >= 0 && age <= 48 * 3600000);
        const data = path.join(root, 'data');
        fs.mkdirSync(data, { mode: 0o700 });
        return await local(program, data, async (uri, db) => {
            const verified = await restore(JSON.parse(fs.readFileSync(keyFile, 'utf8')), copy.file, uri);
            const made = Date.parse(verified.manifest.start);
            check(Date.now() - made <= 48 * 3600000 && made <= Date.now() + 120000);
            return [Math.floor(age / 60000), copy.bytes, ...await compare(db, verified)];
        });
    } finally {
        fs.rmSync(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 500 });
    }
}

if (require.main === module) {
    checkNewest(process.argv[2], process.argv[3]).then(row => {
        console.log('minutes bytes collections rows accounts indexes\n' + row.join(' '));
    }).catch(() => {
        console.error('Backup check failed.');
        process.exitCode = 1;
    });
}
module.exports = { compare, local };
