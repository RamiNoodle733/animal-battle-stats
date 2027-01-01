'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { createGunzip } = require('node:zlib');
const { isDeepStrictEqual } = require('node:util');
const { BSON, MongoClient } = require('mongodb');
const { MAGIC, END } = require('../../lib/backup');

const sha = () => crypto.createHash('sha256');
const requireValid = condition => { if (!condition) throw new Error('invalid backup'); };
const decode = raw => BSON.deserialize(raw, { promoteValues: false, bsonRegExp: true });

// How many bytes a value takes, by its BSON type.
const FIXED = { 1: 8, 6: 0, 7: 12, 8: 1, 9: 8, 10: 0, 16: 4, 17: 8, 18: 8, 19: 16, 127: 0, 255: 0 };
function valueEnd(raw, type, at) {
    if (Object.hasOwn(FIXED, type)) return at + FIXED[type];
    if (type === 11) return raw.indexOf(0, raw.indexOf(0, at) + 1) + 1;
    const more = { 2: 4, 3: 0, 4: 0, 5: 5, 12: 16, 13: 4, 14: 4, 15: 0 }[type];
    requireValid(more !== undefined);
    return at + more + raw.readInt32LE(at);
}

// A JavaScript object puts fields named "0" or "12" first. A Map keeps every field where it was.
function inOrder(raw, list = false) {
    const fields = list ? [] : new Map();
    for (let at = 4; raw[at];) {
        const type = raw[at], start = raw.indexOf(0, at + 1) + 1, end = valueEnd(raw, type, start);
        const name = raw.toString('utf8', at + 1, start - 1);
        let value;
        if (type === 3 || type === 4) value = inOrder(raw.subarray(start, end), type === 4);
        else {
            const one = Buffer.concat([Buffer.alloc(4), raw.subarray(at, end), Buffer.alloc(1)]);
            one.writeInt32LE(one.length);
            value = decode(one)[name];
        }
        if (list) fields.push(value);
        else fields.set(name, value);
        at = end;
    }
    return fields;
}

// Keep the same handle open across both passes. Check each ciphertext block
// against the authenticated first pass before giving it to pass two.
async function read(file, position, length) {
    const buffer = Buffer.alloc(length);
    for (let offset = 0; offset < length;) {
        const { bytesRead } = await file.read(buffer, offset, length - offset, position + offset);
        requireValid(bytesRead);
        offset += bytesRead;
    }
    return buffer;
}

async function openEnvelope(file, privateKeys) {
    const { size } = await file.stat();
    const prefix = await read(file, 0, Math.min(size, 4096));
    const start = prefix.indexOf(10, MAGIC.length) + 1;
    const end = size - END.length - 16;
    requireValid(prefix.subarray(0, MAGIC.length).toString() === MAGIC && start > MAGIC.length && end > start);
    const header = prefix.subarray(0, start);
    const info = JSON.parse(header.subarray(MAGIC.length).toString());
    const trailer = await read(file, end, 16 + END.length);
    const iv = Buffer.from(info.iv, 'base64');
    requireValid(trailer.subarray(16).equals(END) && info.version === 1 && info.keyId === privateKeys.id && iv.length === 12);
    const key = crypto.privateDecrypt({ key: privateKeys.unwrap, oaepHash: 'sha256', padding: crypto.constants.RSA_PKCS1_OAEP_PADDING },
        Buffer.from(info.wrapped, 'base64'));
    const hashes = [];
    async function* body(again) {
        for (let at = start, index = 0; at < end; index++) {
            const chunk = await read(file, at, Math.min(256 * 1024, end - at));
            const digest = sha().update(chunk).digest();
            if (again) requireValid(hashes[index].equals(digest));
            else hashes.push(digest);
            at += chunk.length;
            yield chunk;
        }
    }
    return async (visitor, again = false) => {
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAAD(header);
        decipher.setAuthTag(trailer.subarray(0, 16));
        return pipeline(body(again), decipher, createGunzip(), frames, chunks => inspect(chunks, info, visitor));
    };
}

async function* frames(chunks) {
    const size = Buffer.alloc(4);
    let raw, control, filled = 0;
    for await (const chunk of chunks) {
        for (let at = 0; at < chunk.length;) {
            const target = raw || size;
            const n = Math.min(chunk.length - at, target.length - filled);
            chunk.copy(target, filled, at, at + n);
            at += n;
            filled += n;
            if (filled !== target.length) continue;
            if (!raw) {
                const length = size.readInt32LE();
                requireValid(Math.abs(length) >= 5 && Math.abs(length) <= 16 * 1024 * 1024);
                raw = Buffer.allocUnsafe(Math.abs(length));
                control = length < 0;
                if (control) filled = 0;
                else size.copy(raw);
            } else {
                requireValid(raw.readInt32LE() === raw.length && raw.at(-1) === 0);
                yield { raw, control, size };
                raw = null;
                filled = 0;
            }
        }
    }
    requireValid(!raw && !filled);
}

async function inspect(chunks, info, visitor = {}) {
    const catalog = new Map();
    const totals = [];
    let current, hash, rows, metadata, manifest;
    for await (const { raw, control, size } of chunks) {
        requireValid(!manifest);
        if (!control) {
            requireValid(current && current.kind !== 'view');
            const doc = decode(raw);
            requireValid(Object.hasOwn(doc, '_id'));
            hash.update(raw);
            rows++;
            if (visitor.document) await visitor.document(doc, raw);
            continue;
        }
        if (current) {
            totals.push({ name: current.name, rows, sha256: hash.digest('hex'), metadata });
            await visitor.finish?.(current);
        }
        const next = BSON.deserialize(raw);
        if (next.type === 'manifest') {
            manifest = next;
            continue;
        }
        requireValid(next.type === 'collection' && typeof next.name === 'string' && next.name &&
            !next.name.startsWith('system.') && !catalog.has(next.name) && Array.isArray(next.indexes) &&
            next.options && ['collection', 'view', 'timeseries'].includes(next.kind));
        current = next;
        catalog.set(next.name, next);
        hash = sha();
        rows = 0;
        metadata = sha().update(size).update(raw).digest('hex');
        await visitor.begin?.(next);
    }
    requireValid(manifest && manifest.version && typeof manifest.snapshot === 'boolean' && manifest.start === info.madeAt &&
        Date.parse(manifest.end) >= Date.parse(manifest.start) && isDeepStrictEqual(totals, manifest.collections));
    return { manifest, catalog };
}

async function withCopy(filename, keys, action) {
    const file = await fs.promises.open(filename, 'r');
    try {
        const pass = await openEnvelope(file, keys);
        const verified = await pass();
        if (action) await action(verified, visitor => pass(visitor, true));
        return verified;
    } finally {
        await file.close();
    }
}

function indexSpec(index) {
    const { ns, v, ...spec } = index;
    if (v) spec.version = v;
    // listIndexes represents all indexed text fields as one internal pair.
    if (spec.key._fts === 'text') {
        const key = {};
        for (const [field, direction] of Object.entries(spec.key)) {
            if (field === '_fts') {
                for (const name of Object.keys(spec.weights)) key[name] = 'text';
            } else if (field !== '_ftsx') key[field] = direction;
        }
        spec.key = key;
    }
    if (spec.collation) {
        spec.collation = { ...spec.collation };
        delete spec.collation.version;
    }
    return spec;
}

function destination(db) {
    let collection, batch = [], bytes = 0;
    async function flush() {
        if (batch.length) await collection.insertMany(batch, { ordered: true, forceServerObjectId: true });
        batch = [];
        bytes = 0;
    }
    return {
        async begin({ name, options }) {
            const settings = collectionOptions(options);
            collection = await db.createCollection(name, settings);
        },
        async document(doc, raw) {
            batch.push(raw.equals(BSON.serialize(doc)) ? doc : inOrder(raw));
            bytes += raw.length;
            if (batch.length >= 200 || bytes >= 2 * 1024 * 1024) await flush();
        },
        async finish({ indexes, kind }) {
            await flush();
            if (kind === 'view') return;
            const existing = new Set((await collection.listIndexes().toArray()).map(index => index.name));
            const extra = indexes.filter(index => !existing.has(index.name)).map(indexSpec);
            if (extra.length) await collection.createIndexes(extra);
        }
    };
}

function collectionOptions(options) {
    const settings = { ...options };
    if (options.collation) {
        settings.collation = { ...options.collation };
        delete settings.collation.version;
    }
    return settings;
}

async function restoreInto(db, second, live = false) {
    if (!db.databaseName.endsWith('-test') && !live) throw new Error('target');
    if ((await db.listCollections({}, { nameOnly: true }).toArray()).length) throw new Error('not empty');
    await second(destination(db));
}

// Passes only these collections on.
function only(names, visitor) {
    let on = false;
    return {
        async begin(next) {
            on = names.includes(next.name);
            if (on) await visitor.begin(next);
        },
        async document(...document) { if (on) await visitor.document(...document); },
        async finish(next) { if (on) await visitor.finish(next); }
    };
}

// whole: a second file with everything, for what a light copy left out
async function restore(keys, filename, uri, live = false, whole) {
    return withCopy(filename, keys, async ({ manifest }, second) => {
        const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
        try {
            await restoreInto(client.db(), second, live);
            if (whole && manifest.without) await withCopy(whole, keys, (_, again) => again(only(manifest.without, destination(client.db()))));
        } finally {
            await client.close();
        }
    });
}

if (require.main === module) {
    const [keyFile, file, uri, ...flags] = process.argv.slice(2);
    const whole = flags.includes('--with') ? flags[flags.indexOf('--with') + 1] : undefined;
    Promise.resolve().then(() => restore(JSON.parse(fs.readFileSync(keyFile, 'utf8')), file, uri,
        flags.includes('--yes-this-is-the-new-live-database'), whole)).then(({ manifest }) => {
        console.log('Restored collections:', manifest.collections.length);
        if (manifest.without) console.log(whole ? 'From the whole copy:' : 'Not in this light copy, --with <whole copy> adds it:', manifest.without.join(', '));
    }).catch(error => {
        console.error(error.message === 'target' ? 'Use a -test database or explicitly confirm the new live database.' :
            error.message === 'not empty' ? 'The destination must be empty.' : 'Restore failed. Do not use this destination.');
        process.exitCode = 1;
    });
}
module.exports = { inOrder, restore, withCopy, restoreInto, only };
