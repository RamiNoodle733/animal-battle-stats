'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { DatabaseSync } = require('node:sqlite');
const { BSON, Decimal128, ObjectId, Double, Long } = require('mongodb');
const { backupRoute, writeBackup, copyMongo, rawCursor, record, END, MAGIC } = require('../lib/backup');
const { inOrder, withCopy, restore, restoreInto, only } = require('../scripts/backup/restore.cjs');
const { generate } = require('../scripts/backup/make-keys.cjs');
const { signature, fetchCopy, request } = require('../scripts/backup/get.cjs');
const worker = import('../edge/backup.mjs');

const { publicKeys, privateKeys } = generate();
const secret = crypto.randomBytes(32).toString('hex');
const fake = 'FixtureOnly29871';
const address = fake + '@example.invalid';
const raw = BSON.serialize({
    _id: new ObjectId(), username: fake, email: address, when: new Date(), balance: Decimal128.fromString('3.00'),
    cards: [{ n: new Double(12), big: Long.fromNumber(87) }], type: 'manifest', name: 'users'
});
const collections = [
    { name: 'users', indexes: [{ name: '_id_', key: { _id: 1 } }], options: {}, documents: [raw] },
    { name: 'empty', indexes: [], options: {}, documents: [] }
];

async function encoded(data = collections) {
    const out = [];
    const summary = await writeBackup({ publicKeys, snapshot: true, collections: data, write: b => out.push(b) });
    return { bytes: Buffer.concat(out), summary };
}

function fileFor(t) {
    const folder = fs.mkdtempSync(path.resolve(__dirname, '.backup-test-'));
    t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    return path.join(folder, 'fixture.abs');
}

test('authenticated file preserves exact BSON, empty collections and metadata without disclosing a player', async t => {
    const file = fileFor(t);
    const { bytes, summary } = await encoded();
    assert.equal(bytes.includes(fake), false);
    assert.equal(bytes.includes(address), false);
    assert.equal(bytes.length, summary.bytes);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), summary.sha256);
    assert.equal(bytes.equals((await encoded()).bytes), false);
    fs.writeFileSync(file, bytes);
    const seen = [];
    const { manifest, catalog } = await withCopy(file, privateKeys, async (_, pass) => {
        await pass({ document(doc, data) {
            assert.ok(raw.equals(data));
            assert.ok(raw.equals(BSON.serialize(doc)));
            seen.push(doc.username);
        } });
    });
    assert.deepEqual(seen, [fake]);
    assert.deepEqual(catalog.get('users').indexes, collections[0].indexes);
    assert.deepEqual(manifest.collections.map(c => c.rows), [1, 0]);
    assert.equal(manifest.snapshot, true);
    await assert.rejects(restore(privateKeys, file, 'mongodb://127.0.0.1:1/untouched'), /target/);
});

test('changed ciphertext, tag, header, missing end, wrong key and swapped manifest fail before writes', async t => {
    const file = fileFor(t);
    const { bytes } = await encoded();
    const flip = position => {
        const result = Buffer.from(bytes);
        result[position] ^= 1;
        return result;
    };
    const other = generate().privateKeys;
    let writes = 0;
    const refuse = async (data, keys = privateKeys) => {
        fs.writeFileSync(file, data);
        await assert.rejects(withCopy(file, keys, () => { writes++; }));
    };
    await refuse(flip(bytes.length - END.length - 30));
    await refuse(flip(bytes.length - END.length - 1));
    await refuse(flip(MAGIC.length + 30));
    await refuse(bytes.subarray(0, -1));
    await refuse(bytes, { ...other, id: privateKeys.id });
    // Re-encrypt with a valid tag so the manifest checks themselves must reject it.
    const zlib = require('node:zlib');
    const start = bytes.indexOf(10, MAGIC.length) + 1;
    const header = bytes.subarray(0, start);
    const info = JSON.parse(header.subarray(MAGIC.length).toString());
    const key = crypto.privateDecrypt({ key: privateKeys.unwrap, oaepHash: 'sha256' }, Buffer.from(info.wrapped, 'base64'));
    const cipher = crypto.createCipheriv('aes-256-gcm', key, Buffer.from(info.iv, 'base64'));
    cipher.setAAD(header);
    const swapped = record({ type: 'manifest', version: '1', start: info.madeAt, end: info.madeAt, snapshot: true, collections: [] });
    const plain = Buffer.concat([record({ type: 'collection', name: 'users', options: {}, indexes: [], kind: 'collection' }), raw, swapped]);
    await refuse(Buffer.concat([header, cipher.update(zlib.gzipSync(plain)), cipher.final(), cipher.getAuthTag(), END]));
    assert.equal(writes, 0);
});

const auth = (at = Math.floor(Date.now() / 1000)) => at + '.' + crypto.createHmac('sha256', secret).update('abs-backup:' + at).digest('hex');

async function serve(t, options) {
    const route = backupRoute({ publicKeys, connect: async () => ({}), save: async () => {},
        limit: async () => ({ allowed: true }), ...options });
    const server = http.createServer((req, res) => route(req, res, () => res.writeHead(404).end('Not found'), secret));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => { server.closeAllConnections(); server.close(); });
    return (headers = {}, method = 'GET') => fetch('http://127.0.0.1:' + server.address().port + '/api/backup-stream', { headers, method });
}

test('only fresh dedicated signatures work, including when edge headers are present', async t => {
    const get = await serve(t, { connect: async () => null });
    const valid = { 'x-abs-backup': auth() };
    const seconds = Math.floor(Date.now() / 1000);
    for (const headers of [{}, { 'x-abs-edge-secret': secret }, { 'x-abs-backup': auth(seconds - 301) },
        { 'x-abs-backup': auth(seconds + 310) }, { 'x-abs-backup': seconds + '.' + '0'.repeat(64) }]) {
        assert.equal((await get(headers)).status, 404);
    }
    assert.equal((await get(valid, 'POST')).status, 404);
    assert.equal((await get(valid)).status, 503);
    const disabled = await serve(t, { publicKeys: { ready: false } });
    assert.equal((await disabled(valid)).status, 404);
    const site = await import('../edge/worker.mjs');
    assert.equal((await site.handle(new Request('https://example.invalid/api/backup-stream', { headers: valid }), {})).status, 404);
});

test('concurrent streams are refused and failures never send driver messages', async t => {
    const gate = Promise.withResolvers();
    const began = Promise.withResolvers();
    const notes = [];
    const headers = { 'x-abs-backup': auth() };
    const get = await serve(t, {
        async limit(policy) {
            assert.equal(policy.max, 8);
            assert.equal(policy.windowMs, 3600000);
            return { allowed: true };
        },
        save: async value => { notes.push(value); },
        async copy(_, output) {
            began.resolve();
            await gate.promise;
            return writeBackup({ ...output, collections, snapshot: false });
        }
    });
    const first = get(headers);
    await began.promise;
    assert.equal((await get(headers)).status, 429);
    gate.resolve();
    const response = await first;
    const data = Buffer.from(await response.arrayBuffer());
    assert.ok(data.subarray(-8).equals(END));
    assert.equal(notes[0].bytes, data.length);
    assert.equal(notes[0].rows.users, 1);
    const fails = await serve(t, { copy: async () => { throw new Error(address); } });
    const failed = await fails(headers);
    assert.equal(failed.status, 503);
    assert.equal(await failed.text(), '');
    assert.equal(JSON.stringify([...failed.headers]).includes(fake), false);
    const limited = await serve(t, { limit: async () => ({ allowed: false }) });
    assert.equal((await limited(headers)).status, 429);
});

test('our Workers use no fetch option their runtime refuses', () => {
    // Cloudflare throws on redirect: 'error', Node doesn't, so no other test here would notice.
    const folder = path.join(__dirname, '../edge');
    for (const file of fs.readdirSync(folder).filter(name => /\.[cm]?js$/.test(name))) {
        assert.doesNotMatch(fs.readFileSync(path.join(folder, file), 'utf8'), /redirect: 'error',/, file);
    }
});

test('nothing of a deleted account goes into a copy', () => {
    const filters = {};
    const find = name => filter => { filters[name] = filter; return { sort: () => [] }; };
    for (const name of ['siteactivity', 'users']) rawCursor({ collectionName: name, find: find(name) });
    assert.deepEqual(filters, { siteactivity: { expiresAt: { $exists: false } }, users: {} });
});

test('unsupported snapshots use plain reads and exclude only what ends by itself', async t => {
    const file = fileFor(t);
    const out = [];
    const db = {
        listCollections: () => ({ toArray: async () => ['presence', 'rate_limit_buckets', 'deleted_accounts', 'users'].map(name => ({ name, type: 'collection' })) }),
        client: { startSession: () => ({ endSession: async () => {} }) },
        collection(name) {
            assert.equal(name, 'users');
            return {
                findOne: async () => { throw new Error('snapshot unavailable'); },
                listIndexes: () => ({ toArray: async () => [] }),
                find(_, options) {
                    assert.equal(options.raw, true);
                    assert.equal(options.session, undefined);
                    return { sort: () => [raw] };
                }
            };
        }
    };
    await copyMongo(db, { publicKeys, write: b => out.push(b) });
    fs.writeFileSync(file, Buffer.concat(out));
    assert.equal((await withCopy(file, privateKeys)).manifest.snapshot, false);
    const get = await serve(t, { copy: async (_, output, restart) => {
        if (restart) return writeBackup({ ...output, collections, snapshot: false });
        await output.write(Buffer.from(MAGIC));
        throw Object.assign(new Error(fake), { code: 286 });
    } });
    const first = await get({ 'x-abs-backup': auth() });
    assert.equal(await first.text(), MAGIC + '\nABSRETRY1');
    const second = await get({ 'x-abs-backup': auth(), 'x-abs-restart': '1' });
    fs.writeFileSync(file, Buffer.from(await second.arrayBuffer()));
    assert.equal((await withCopy(file, privateKeys)).manifest.snapshot, false);
});

test('seven nights, one per older UTC week, never lose the last whole copy', async () => {
    const { keepCopies } = await worker;
    const now = Date.UTC(2026, 11, 27, 12);
    const day = 86400000;
    const copies = Array.from({ length: 40 }, (_, id) => ({ id, made: now - id * day, whole: 1 }));
    copies.push({ id: 40, made: now - 2, whole: 0 }, { id: 41, made: now - 3, whole: 1 });
    assert.deepEqual([...keepCopies(copies, now)], [0, 1, 2, 3, 4, 5, 6, 7, 14, 21, 28]);
    assert.deepEqual([...keepCopies(copies, now + 31 * day)], [0]);
    assert.deepEqual([...keepCopies([...copies, { id: 50, made: now + 31 * day, whole: 1 }], now + 31 * day)], [50]);
});

test('every application cursor uses the same pinned snapshot and the drill rereads accounts and indexes', async t => {
    const { compare } = require('../scripts/backup/check.cjs');
    const file = fileFor(t);
    const out = [];
    let closed = false;
    const session = { endSession: async () => { closed = true; } };
    const db = {
        client: { startSession(options) {
            assert.equal(options.snapshot, true);
            return session;
        } },
        listCollections: () => ({ toArray: async () => collections.map(c => ({ name: c.name, type: 'collection', options: c.options })) }),
        collection(name) {
            const c = collections.find(item => item.name === name);
            return {
                findOne: async (_, options) => {
                    assert.equal(options.session, session);
                    session.snapshotTime = new Date();
                },
                listIndexes: () => ({ toArray: async () => c.indexes }),
                find(_, options) {
                    assert.equal(options.session, closed ? undefined : session);
                    assert.equal(options.raw, true);
                    return { sort: () => c.documents };
                }
            };
        }
    };
    await copyMongo(db, { publicKeys, write: b => out.push(b) });
    assert.ok(closed);
    fs.writeFileSync(file, Buffer.concat(out));
    const verified = await withCopy(file, privateKeys);
    assert.equal(verified.manifest.snapshot, true);
    assert.deepEqual(await compare(db, verified), [2, 1, 1, 1]);
    verified.catalog.get('users').indexes[0].key._id = -1;
    await assert.rejects(compare(db, verified), /check/);
});

test('the visit log comes last and outside the snapshot', async t => {
    const read = [];
    const session = { endSession: async () => {} };
    const db = {
        client: { startSession: () => session },
        listCollections: () => ({ toArray: async () => ['siteactivity', 'users', 'votes'].map(name => ({ name, type: 'collection' })) }),
        collection: name => ({
            collectionName: name,
            findOne: async () => { session.snapshotTime = new Date(); },
            listIndexes: () => ({ toArray: async () => [] }),
            find: (_, options) => { read.push([name, options.session === session]); return { sort: () => [] }; }
        })
    };
    await copyMongo(db, { publicKeys, write() {} });
    assert.deepEqual(read, [['users', true], ['votes', true], ['siteactivity', false]]);
    read.length = 0;
    const light = [];
    await copyMongo(db, { publicKeys, write: b => light.push(b) }, false, true);
    assert.deepEqual(read, [['users', true], ['votes', true]], 'a light copy leaves it out');
    const file = fileFor(t);
    fs.writeFileSync(file, Buffer.concat(light));
    const { manifest, catalog } = await withCopy(file, privateKeys);
    assert.deepEqual(manifest.without, ['siteactivity']);
    assert.deepEqual([...catalog.keys()], ['users', 'votes']);
});

test('the stream leaves the visit log out only when it is asked to', async t => {
    const asked = [];
    const get = await serve(t, { copy: async (_, output, fallback, light) => { asked.push([fallback, light]); await output.write(Buffer.from('x')); } });
    for (const more of [{}, { 'x-abs-light': '1' }, { 'x-abs-light': '1', 'x-abs-restart': '1' }]) await (await get({ 'x-abs-backup': auth(), ...more })).text();
    assert.deepEqual(asked, [[false, false], [false, true], [true, true]]);
});

test('what a light copy left out comes from the whole one', async t => {
    const log = { name: 'siteactivity', indexes: [], options: {}, documents: [BSON.serialize({ _id: 1, page: '/' })] };
    const file = fileFor(t), made = [];
    fs.writeFileSync(file, (await encoded([...collections, log])).bytes);
    const note = word => async one => { made.push(word + ' ' + (one.name ?? one._id)); };
    await withCopy(file, privateKeys, (_, second) => second(only(['siteactivity'], { begin: note('begin'), document: note('row'), finish: note('end') })));
    assert.deepEqual(made, ['begin siteactivity', 'row 1', 'end siteactivity']);
});

test('a snapshot that got too old asks for a new start', async t => {
    const get = await serve(t, { copy: async (_, output) => {
        await output.write(Buffer.from(MAGIC));
        // MongoDB's own words. They don't say "snapshot".
        throw Object.assign(new Error('Read timestamp Timestamp(1798768684, 1) is older than the oldest available timestamp.'), { code: 239 });
    } });
    assert.equal(await (await get({ 'x-abs-backup': auth() })).text(), MAGIC + '\nABSRETRY1');
});

test('owner signature binds method, exact query and time. Disabled worker cannot wake the server', async () => {
    const { default: service, owner } = await worker;
    const route = '/api/backup/get?copy=one';
    const seconds = Math.floor(Date.now() / 1000);
    const headers = { 'x-abs-owner': signature(privateKeys.sign, route, seconds) };
    const req = (path, method = 'GET') => new Request('https://example.invalid' + path, { headers, method });
    assert.ok(await owner(req(route), publicKeys.owner, seconds));
    assert.ok(!await owner(req(route + '2'), publicKeys.owner, seconds));
    assert.ok(!await owner(req(route, 'POST'), publicKeys.owner, seconds));
    assert.ok(!await owner(req(route), publicKeys.owner, seconds + 121));
    const now = '/api/backup/start';
    headers['x-abs-owner'] = signature(privateKeys.sign, now, seconds, 'POST');
    assert.ok(await owner(req(now, 'POST'), publicKeys.owner, seconds));
    assert.ok(!await owner(req(now), publicKeys.owner, seconds));
    headers['x-abs-owner'] = signature(privateKeys.sign, route, seconds);
    if (!require('../config/backup-keys.json').ready) {
        await service.scheduled({}, {});
        assert.equal((await (await service.fetch(req('/api/backup'), {})).json()).ready, false);
        assert.equal((await service.fetch(req(route), {})).status, 404);
    }
});

function digestStream() {
    const hash = crypto.createHash('sha256');
    const done = Promise.withResolvers();
    const stream = new WritableStream({ write(chunk) { hash.update(chunk); }, close() { done.resolve(hash.digest()); }, abort() { done.resolve(null); } });
    stream.digest = done.promise;
    return stream;
}

test('bounded pieces, split trailer, storage guard and incomplete responses', async () => {
    const { receive } = await worker;
    const { bytes, summary } = await encoded([{ ...collections[0], documents: [BSON.serialize({ _id: 1, large: crypto.randomBytes(1100000) })] }]);
    const pieces = [];
    const stream = new ReadableStream({ start(c) {
        for (const b of [bytes.subarray(0, 1), bytes.subarray(1, -3), bytes.subarray(-3)]) c.enqueue(b);
        c.close();
    } });
    const saved = await receive(new Response(stream), 0, publicKeys.id, (i, b) => { pieces[i] = Buffer.from(b.slice(0)); }, digestStream());
    assert.equal(saved.sha256, summary.sha256);
    assert.equal(pieces.length, 2);
    assert.ok(pieces.every(p => p.length <= 1000000));
    assert.ok(Buffer.concat(pieces).equals(bytes));
    const run = (response, used = 0) => receive(response, used, publicKeys.id, () => {}, digestStream());
    await assert.rejects(run(new Response(bytes.subarray(0, -1))), /incomplete/);
    await assert.rejects(run(new Response(bytes, { headers: { 'Content-Length': bytes.length + 1 } })), /incomplete/);
    await assert.rejects(run(new Response(bytes), 2999999999), /3 GB/);
    await assert.rejects(run(new Response('\nABSRETRY1')), /snapshot/);
});

test('SQLite hides incomplete rows, serves exact pieces and exposes only small public status', async t => {
    const { Copies } = await worker;
    const db = new DatabaseSync(':memory:');
    t.after(() => db.close());
    const sql = { exec(query, ...values) { return { toArray: () => db.prepare(query).all(...values) }; } };
    const copies = new Copies({ storage: { sql, get: async () => undefined } }, { BUILD: 'test' });
    const ask = route => copies.fetch(new Request('https://copies' + route));
    copies.sql('INSERT INTO copies(id,made,whole,bytes) VALUES(?,?,?,?)', 'old', 1, 1, 3);
    copies.sql('INSERT INTO copies(id,made) VALUES(?,?)', 'partial', Date.now());
    copies.sql('INSERT INTO pieces VALUES(?,?,?)', 'old', 0, Buffer.from('12'));
    copies.sql('INSERT INTO pieces VALUES(?,?,?)', 'old', 1, Buffer.from('3'));
    copies.sql('INSERT INTO pieces VALUES(?,?,?)', 'partial', 0, Buffer.from('4'));
    assert.equal((await ask('/get?copy=partial')).status, 404);
    for (let n = 0; n < 7; n++) copies.sql('INSERT INTO copies(id,made,whole,bytes) VALUES(?,?,?,?)', 'light' + n, Date.now() - n * 1000, 2, 1);
    copies.sql('INSERT INTO pieces VALUES(?,?,?)', 'light0', 0, Buffer.from('5'));
    copies.prune();
    assert.deepEqual(copies.list(2).map(c => c.id), ['light0', 'light1', 'light2', 'light3', 'light4'], 'five light copies stay, next to the whole ones');
    assert.equal(await (await ask('/get?copy=light0')).text(), '5');
    const listed = await (await ask('/list')).json();
    assert.deepEqual([listed.copies.length, listed.light.length], [1, 5]);
    assert.equal(copies.sql('SELECT * FROM pieces').length, 3);
    const status = await ask('/status');
    assert.match(status.headers.get('Cache-Control'), /no-store/);
    assert.deepEqual(await status.json(), { build: 'test', last: '1970-01-01', light: new Date().toISOString().slice(0, 10), whole: true, copies: 1, overdue: true });
    // Five on one busy day don't push out the nights before it.
    for (let n = 1; n < 10; n++) copies.sql('INSERT INTO copies(id,made,whole,bytes) VALUES(?,?,?,?)', 'night' + n, Date.now() - n * 86400000, 2, 1);
    copies.sql('INSERT INTO copies(id,made,whole,bytes) VALUES(?,?,?,?)', 'night40', Date.now() - 40 * 86400000, 2, 1);
    copies.prune();
    const nights = copies.list(2).map(c => c.id).filter(id => id.startsWith('night'));
    assert.deepEqual(nights.slice(0, 6), ['night1', 'night2', 'night3', 'night4', 'night5', 'night6']);
    assert.ok(nights.length <= 8 && !nights.includes('night40'), 'older ones once a week, and nothing for longer than thirty days');
    assert.equal(await (await ask('/get?copy=old')).text(), '123');
});

test('a failed transfer arms the alarm, a late snapshot restarts, then signed download verifies the stored file', async t => {
    const { Copies, default: service } = await worker;
    // Use the same bundled config object as the Worker, in this process only.
    const config = require('../config/backup-keys.json');
    const saved = { ...config };
    Object.assign(config, publicKeys);
    const originalDigest = globalThis.crypto.DigestStream;
    globalThis.crypto.DigestStream = digestStream;
    const sqlite = new DatabaseSync(':memory:');
    t.after(() => {
        sqlite.close();
        if (originalDigest) globalThis.crypto.DigestStream = originalDigest;
        else delete globalThis.crypto.DigestStream;
        for (const key of Object.keys(config)) delete config[key];
        Object.assign(config, saved);
    });
    const kv = new Map();
    let alarm = 0, requests = 0, restarts = 0, broken = false;
    const taken = [];
    const storage = {
        sql: { exec(query, ...values) {
            const args = values.map(value => value instanceof ArrayBuffer ? Buffer.from(value) : value);
            return { toArray: () => sqlite.prepare(query).all(...args) };
        } },
        put: async (key, value) => kv.set(key, value), get: async key => kv.get(key), delete: async key => kv.delete(key),
        setAlarm: async when => { alarm = when; }, deleteAlarm: async () => { alarm = 0; }
    };
    const env = { ABS_ORIGIN: 'https://origin.invalid', ABS_EDGE_SECRET: secret };
    const copies = new Copies({ storage }, env);
    env.COPIES = { idFromName: () => 1, get: () => ({ fetch: url => copies.fetch(new Request(url)) }) };
    const { bytes } = await encoded();
    t.mock.method(globalThis, 'fetch', async (url, init) => {
        if (!url.startsWith(env.ABS_ORIGIN)) return service.fetch(new Request(url, init), env);
        if (url.endsWith('/healthz')) return new Response('ok');
        if (!require('../lib/backup').authorized(init.headers['x-abs-backup'], secret)) return new Response(null, { status: 404 });
        requests++;
        if (requests === 1 || (broken && init.headers['x-abs-light'] !== '1')) return new Response(bytes.subarray(0, -1));
        if (init.headers['x-abs-restart'] !== '1') return new Response('partial\nABSRETRY1');
        restarts++;
        taken.push(init.headers['x-abs-light'] === '1' ? 'light' : 'whole');
        return new Response(bytes);
    });
    const start = Date.now();
    await service.scheduled({}, env);
    assert.equal(copies.list().length, 0);
    assert.equal(kv.get('failed'), 'incomplete');
    assert.ok(alarm >= start + 20 * 60000 && alarm <= Date.now() + 20 * 60000);
    await copies.alarm();
    assert.equal(alarm, 0);
    assert.equal(restarts, 2);
    assert.deepEqual(taken, ['light', 'whole'], 'the night makes the small one first');
    assert.deepEqual([copies.list().length, copies.list(2).length], [1, 1]);
    assert.equal(copies.sql('SELECT * FROM copies').length, 2);
    const folder = path.dirname(fileFor(t));
    const newest = await fetchCopy(privateKeys.sign, folder);
    assert.ok(fs.readFileSync(newest.file).equals(bytes));
    // One more right now: only the owner's POST arms the alarm, the newer copy of a night replaces the older one.
    for (const method of ['GET', 'POST']) {
        assert.equal((await service.fetch(new Request('https://example.invalid/api/backup/start', { method }), env)).status, 404);
    }
    assert.equal(alarm, 0);
    assert.deepEqual(await (await request(privateKeys.sign, '/api/backup/start', 'POST')).json(), { started: true });
    assert.ok(alarm > 0 && alarm <= Date.now());
    await copies.alarm();
    assert.equal(alarm, 0);
    assert.equal(copies.list().length, 1);
    assert.notEqual(copies.list()[0].id, newest.id);
    assert.deepEqual(await (await request(privateKeys.sign, '/api/backup/start?light=1', 'POST')).json(), { started: true });
    await copies.alarm();
    assert.deepEqual(taken, ['light', 'whole', 'whole', 'light']);
    assert.deepEqual([copies.list().length, copies.list(2).length], [1, 2]);
    const small = await fetchCopy(privateKeys.sign, folder, 1, true);
    assert.equal(small.id, copies.list(2)[0].id);
    fs.rmSync(small.file);
    await assert.rejects(request(privateKeys.sign, '/api/backup/start?light=2', 'POST'), /download/);
    // A night with a fresh light copy and a whole one from this week has nothing to do.
    await service.scheduled({}, env);
    assert.deepEqual(taken.slice(4), []);
    assert.equal(alarm, 0);
    // The next night makes a light one. The visit log comes along again after a week.
    const older = (days, whole) => copies.sql('UPDATE copies SET made=made-? WHERE whole=?', days * 86400000, whole);
    older(1, 2);
    await service.scheduled({}, env);
    assert.deepEqual(taken.slice(4), ['light']);
    older(7, 1);
    await service.scheduled({}, env);
    assert.deepEqual(taken.slice(4), ['light', 'whole']);
    assert.equal(requests - restarts, 2, 'after one snapshot that came too late nobody asks for another for three days');
    kv.set('slow', Date.now() - 4 * 86400000);
    older(1, 2);
    await service.scheduled({}, env);
    assert.equal(requests - restarts, 3, 'then it gets a new chance');
    // When the big one breaks off, the night tries it once more and leaves it at that. Its light copy is safe.
    older(8, 1);
    older(1, 2);
    broken = true;
    const [before, sent] = [copies.list(2).length, requests];
    await service.scheduled({}, env);
    for (let n = 0; alarm && n < 9; n++) await copies.alarm();
    assert.deepEqual([copies.list(2).length - before, requests - sent, kv.get('failed')], [1, 3, 'incomplete']);
    broken = false;
    copies.sql('UPDATE copies SET sha256=?', 'bad');
    await assert.rejects(fetchCopy(privateKeys.sign, folder), /checksum/);
    assert.equal(fs.readdirSync(folder).length, 1);
});

test('a restored document keeps every field in its place, also those named by a number', () => {
    const { Binary, Code, Decimal128, Long, MaxKey, ObjectId, Timestamp, BSONRegExp } = require('mongodb');
    const yes = new Map([['7', 3], ['lion', 2], ['0', 1.5], ['12', Long.fromNumber(2 ** 40)]]);
    const raw = Buffer.from(BSON.serialize(new Map([['_id', new ObjectId()], ['yes', yes], ['2', 'zwölf'], ['when', new Date(5)], ['list', [yes, null, [true, yes]]],
        ['bytes', new Binary(Buffer.from([1, 0, 2]))], ['money', Decimal128.fromString('1.20')], ['at', new Timestamp({ t: 4, i: 1 })], ['find', new BSONRegExp('a+', 'i')],
        ['run', new Code('x', { 3: 1, a: 2 })], ['last', new MaxKey()], ['1', 'end']])));
    assert.ok(!raw.equals(BSON.serialize(BSON.deserialize(raw, { promoteValues: false, bsonRegExp: true }))));
    assert.ok(raw.equals(BSON.serialize(inOrder(raw))));
});

test('an empty destination gets BSON and indexes. No flag permits overwriting an existing database', async t => {
    const file = fileFor(t);
    const index = { name: 'by_name', key: { username: 1 }, unique: true };
    const data = [{ ...collections[0], indexes: [...collections[0].indexes, index] }, collections[1]];
    fs.writeFileSync(file, (await encoded(data)).bytes);
    const created = [], inserted = [], indexes = [];
    const db = {
        databaseName: 'new-test',
        listCollections: () => ({ toArray: async () => created }),
        async createCollection(name) {
            created.push(name);
            return {
                listIndexes: () => ({ toArray: async () => collections[0].indexes }),
                insertMany: async docs => inserted.push(...docs),
                createIndexes: async specs => indexes.push(...specs)
            };
        }
    };
    await withCopy(file, privateKeys, (_, second) => restoreInto(db, second));
    assert.deepEqual(created, ['users', 'empty']);
    assert.deepEqual(indexes, [index]);
    assert.equal(inserted.length, 1);
    assert.ok(raw.equals(BSON.serialize(inserted[0])));
    await assert.rejects(restoreInto(db, () => assert.fail(), true), /not empty/);
});
