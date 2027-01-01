'use strict';

const crypto = require('node:crypto');
const { once } = require('node:events');
const { pipeline } = require('node:stream/promises');
const { createGzip } = require('node:zlib');
const { BSON } = require('mongodb');
const keys = require('../config/backup-keys.json');
const { version } = require('../package.json');

const MAGIC = 'ABSBACKUP1\n';
const END = Buffer.from('\nABSEND1');
const RETRY = Buffer.from('\nABSRETRY1');
// What we keep of a deleted account ends 30 days after the day it was deleted. A copy can be 30 days old itself, so none of it goes in.
const SKIP = new Set(['presence', 'rate_limit_buckets', 'deleted_accounts']);
// The visit log: most of the copy, and it only grows at its end. A light copy leaves it out.
const ENDING = new Set(['siteactivity']);
const sha = () => crypto.createHash('sha256');
const now = () => new Date().toISOString();

function authorized(header, secret, seconds = Math.floor(Date.now() / 1000)) {
    const match = typeof header === 'string' && /^(\d{10})\.([a-f0-9]{64})$/.exec(header);
    if (!match || !secret || secret.length < 32 || Math.abs(seconds - Number(match[1])) > 300) return false;
    const expected = crypto.createHmac('sha256', secret).update('abs-backup:' + match[1]).digest();
    return crypto.timingSafeEqual(expected, Buffer.from(match[2], 'hex'));
}

// A negative length introduces a control record. Positive lengths are part of
// Mongo's original BSON, so even a document shaped like a manifest is unambiguous.
function record(value) {
    const body = BSON.serialize(value);
    const size = Buffer.alloc(4);
    size.writeInt32LE(-body.length);
    return Buffer.concat([size, body]);
}

async function* records(collections, manifest) {
    for await (const { name, options, indexes, documents, kind = 'collection' } of collections) {
        const metadata = record({ type: 'collection', name, options, indexes, kind });
        yield metadata;
        const hash = sha();
        let rows = 0;
        for await (const document of documents) {
            if (!(document instanceof Uint8Array)) throw new Error('bson');
            const raw = Buffer.from(document.buffer, document.byteOffset, document.byteLength);
            if (raw.readInt32LE() !== raw.length) throw new Error('bson');
            hash.update(raw);
            rows++;
            yield raw;
        }
        manifest.collections.push({ name, rows, sha256: hash.digest('hex'), metadata: sha().update(metadata).digest('hex') });
    }
    manifest.end = now();
    yield record(manifest);
}

// Only the sink sees bytes destined for HTTP. Never pipe driver errors to it.
async function writeBackup({ collections, publicKeys, snapshot, write, signal, without = [] }) {
    const key = crypto.randomBytes(32);
    const iv = crypto.randomBytes(12);
    const rsa = crypto.createPublicKey(publicKeys.wrap);
    if (rsa.asymmetricKeyType !== 'rsa' || rsa.asymmetricKeyDetails.modulusLength !== 3072) throw new Error('key');
    const wrapped = crypto.publicEncrypt({ key: rsa, oaepHash: 'sha256', padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, key);
    const start = now();
    const header = Buffer.from(MAGIC + JSON.stringify({
        version: 1, madeAt: start, keyId: publicKeys.id, wrapped: wrapped.toString('base64'), iv: iv.toString('base64')
    }) + '\n');
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    key.fill(0);
    cipher.setAAD(header);
    const hash = sha();
    let bytes = 0;
    async function send(chunk) {
        hash.update(chunk);
        bytes += chunk.length;
        await write(chunk);
    }
    const manifest = { type: 'manifest', version, start, snapshot, ...(without.length && { without }), collections: [] };
    await send(header);
    await pipeline(records(collections, manifest), createGzip({ level: 6 }), cipher, async (chunks) => {
        for await (const chunk of chunks) await send(chunk);
    }, { signal });
    await send(Buffer.concat([cipher.getAuthTag(), END]));
    return { bytes, sha256: hash.digest('hex'), rows: Object.fromEntries(manifest.collections.map(c => [c.name, c.rows])) };
}

function snapshotError(error) {
    // 239: a snapshot older than the five minutes the database keeps its history for.
    return [20, 72, 123, 239, 246, 286, 303].includes(error?.code) ||
        /snapshot|sessions are not supported|does not support sessions/i.test(error?.message || '');
}

function rawCursor(collection, options = {}, session) {
    const cursor = collection.find(ENDING.has(collection.collectionName) ? { expiresAt: { $exists: false } } : {}, { session, raw: true, batchSize: 200 });
    return options.capped ? cursor : cursor.sort({ _id: 1 });
}

async function* fromMongo(db, catalog, session) {
    for (const { name, type: kind, options = {} } of catalog) {
        const collection = db.collection(name);
        // listIndexes and listCollections do not support snapshot read concern.
        const view = kind === 'view';
        const indexes = view ? [] : await collection.listIndexes().toArray();
        yield { name, kind, options, indexes, documents: view ? [] : rawCursor(collection, options, ENDING.has(name) ? undefined : session) };
    }
}

async function copyMongo(db, output, fallback = false, light = false) {
    // The log comes last and outside the snapshot, so a slow database can take longer for it than a snapshot lives.
    const catalog = (await db.listCollections().toArray())
        .filter(c => !SKIP.has(c.name) && !c.name.startsWith('system.') && !(light && ENDING.has(c.name)))
        .sort((a, b) => ENDING.has(a.name) - ENDING.has(b.name));
    let session;
    try {
        const first = catalog.find(c => c.type !== 'view');
        if (!fallback && first) {
            try {
                session = db.client.startSession({ snapshot: true });
                await db.collection(first.name).findOne({}, { session, projection: { _id: 1 } });
                // The driver pins subsequent reads to this atClusterTime.
                if (!session.snapshotTime) throw new Error('snapshot unsupported');
            } catch (error) {
                if (!snapshotError(error)) throw error;
                await session?.endSession();
                session = undefined;
            }
        }
        return await writeBackup({ ...output, snapshot: Boolean(session), collections: fromMongo(db, catalog, session), ...(light && { without: [...ENDING] }) });
    } finally {
        await session?.endSession();
    }
}

async function connected() {
    const mongoose = await require('./mongodb').connectToDatabase();
    return mongoose.connection.readyState === 1 && mongoose.connection.db;
}

async function note(value) {
    await require('./models/SiteSetting').updateOne({ _id: 'backup' }, { $set: { value } }, { upsert: true });
}

function backupRoute({ publicKeys = keys, connect = connected, save = note, copy = copyMongo,
    limit = policy => require('./distributed-rate-limit').consumeRateLimit(policy) } = {}) {
    let busy = false;
    return async function stream(req, res, missing, secret) {
        res.setHeader('Cache-Control', 'no-store, no-transform');
        if (!publicKeys.ready || req.method !== 'GET' || !authorized(req.headers['x-abs-backup'], secret)) {
            return missing(req, res);
        }
        if (busy) return res.writeHead(429).end();
        busy = true;
        const controller = new AbortController();
        const { signal } = controller;
        res.once('close', () => controller.abort());
        const start = Date.now();
        const fallback = req.headers['x-abs-restart'] === '1';
        const light = req.headers['x-abs-light'] === '1';
        const timing = () => ({ when: new Date(start), seconds: (Date.now() - start) / 1000, ...(light && { light }) });
        let failure = 'database';
        let db;
        try {
            db = await connect();
            if (!db) return res.writeHead(503).end();
            failure = 'limit';
            const result = await limit({ scope: 'backup', identity: 'all', max: 8, windowMs: 3600000 });
            if (!result.allowed) return res.writeHead(429).end();
            failure = 'stream';
            res.setHeader('Content-Type', 'application/octet-stream');
            const summary = await copy(db, { publicKeys, signal, async write(chunk) {
                signal.throwIfAborted();
                if (!res.write(chunk)) await once(res, 'drain', { signal });
            } }, fallback, light);
            res.end();
            await save({ ...timing(), ...summary }).catch(() => {});
        } catch (error) {
            // An HTTP prefix cannot be withdrawn. Ask Copies to discard it and
            // start a fresh, separately encrypted response without a snapshot.
            const restart = !fallback && failure === 'stream' && snapshotError(error);
            if (db) await save({ ...timing(), failed: restart ? 'snapshot' : failure }).catch(() => {});
            if (!res.destroyed) {
                if (restart) res.end(RETRY);
                else if (res.headersSent) res.destroy();
                else res.writeHead(503).end();
            }
        } finally {
            busy = false;
        }
    };
}

module.exports = { stream: backupRoute(), backupRoute, authorized, rawCursor, writeBackup, copyMongo, record, MAGIC, END };
