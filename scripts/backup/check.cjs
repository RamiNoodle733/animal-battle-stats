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

// The reason names a step or a collection, never anything out of a document.
function check(ok, what) {
    if (!ok) throw Object.assign(new Error('check'), { what });
}

function normalized(index) {
    const { ns, ...rest } = index;
    return { ...rest, key: Object.entries(index.key) };
}

async function compare(db, { manifest, catalog }) {
    const actual = (await db.listCollections().toArray()).filter(c => !c.name.startsWith('system.'));
    check(actual.length === catalog.size && catalog.has(User.collection.name), 'the list of collections');
    let accounts = 0, rows = 0, indexes = 0;
    for (const expected of manifest.collections) {
        const { name, options, kind, indexes: definitions } = catalog.get(expected.name);
        const info = actual.find(c => c.name === name);
        check(info && info.type === kind && isDeepStrictEqual(info.options || {}, options), 'options of ' + name);
        if (kind === 'view') continue;
        const collection = db.collection(name);
        const found = await collection.listIndexes().toArray();
        check(found.length === definitions.length, 'indexes of ' + name);
        for (const index of definitions) {
            check(found.some(i => isDeepStrictEqual(normalized(i), normalized(index))), 'indexes of ' + name);
            indexes++;
        }
        const hash = createHash('sha256');
        let count = 0;
        for await (const raw of rawCursor(collection, options)) {
            hash.update(raw);
            count++;
            if (name === User.collection.name) {
                const account = User.hydrate(BSON.deserialize(raw));
                check(account._id && account.username && !account.$errors, 'an account');
                accounts++;
            }
        }
        check(count === expected.rows && hash.digest('hex') === expected.sha256, 'rows of ' + name);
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
        check(client, 'the local database');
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

async function checkNewest(keyFile, program, light) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-check-'));
    try {
        const copy = await download(keyFile, root, 1, light);
        // A light copy is made every night, a whole one every week.
        const age = Date.now() - copy.made, most = (light ? 2 : 9) * 86400000;
        check(age >= 0 && age <= most, 'the age of the newest copy');
        const data = path.join(root, 'data');
        fs.mkdirSync(data, { mode: 0o700 });
        return await local(program, data, async (uri, db) => {
            const verified = await restore(JSON.parse(fs.readFileSync(keyFile, 'utf8')), copy.file, uri);
            const made = Date.parse(verified.manifest.start);
            check(Date.now() - made <= most && made <= Date.now() + 120000, 'the time in the copy');
            return [Math.floor(age / 60000), copy.bytes, ...await compare(db, verified)];
        });
    } finally {
        fs.rmSync(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 500 });
    }
}

if (require.main === module) {
    checkNewest(process.argv[2], process.argv[3], process.argv[4] === 'light').then(row => {
        console.log('minutes bytes collections rows accounts indexes\n' + row.join(' '));
    }).catch(error => {
        console.error('Backup check failed' + (error.what ? ' at ' + error.what : '') + '.');
        process.exitCode = 1;
    });
}
module.exports = { compare, local };
