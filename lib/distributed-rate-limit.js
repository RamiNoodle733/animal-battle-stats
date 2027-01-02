'use strict';

const crypto = require('node:crypto');
const RateLimitBucket = require('./models/RateLimitBucket');

function clientAddress(req = {}) {
    const headers = req.headers || {};
    const forwarded = headers['x-vercel-forwarded-for'] || headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
        return forwarded.split(',')[0].trim().slice(0, 128);
    }
    return String(headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown').slice(0, 128);
}

function requestIdentity(req, authenticatedUserId) {
    const headers = req.headers || {};
    const userAgent = String(headers['user-agent'] || 'unknown').slice(0, 256);
    return authenticatedUserId
        ? `user:${String(authenticatedUserId).slice(0, 128)}`
        : `visitor:${clientAddress(req)}:${userAgent}`;
}

function bucketId(scope, identity, now, windowMs) {
    const windowNumber = Math.floor(now.getTime() / windowMs);
    return crypto.createHash('sha256')
        .update(`${scope}:${identity}:${windowNumber}`)
        .digest('hex');
}

// Only reads on the single server. Rival changes, votes and guesses all write.
// The other public reads (rankings, chat, etc.) have no bucket to move.
// A guest's second report of one post isn't worth a bucket either (reports.js).
const localScopes = new Set(['name', 'record-GET', 'game-record-GET', 'reported']);
const local = new Map();
const capacity = 20000;
let nextExpiry = Infinity;
let overflowAt = -Infinity;

function countLocal(id, max, start, end, now) {
    if (now >= nextExpiry) {
        nextExpiry = Infinity;
        for (const [key, row] of local) {
            if (row.end <= now) local.delete(key);
            else nextExpiry = Math.min(nextExpiry, row.end);
        }
    }
    let row = local.get(id);
    if (!row) {
        // Never evict a live counter. After a spill, keep unseen keys from that
        // window in Mongo even if a shorter window frees space in the meantime.
        if (local.size >= capacity) overflowAt = now;
        if (start <= overflowAt) return null;
        row = { count: 0, end };
        local.set(id, row);
        nextExpiry = Math.min(nextExpiry, end);
    }
    const allowed = row.count < max;
    if (allowed) row.count++;
    return { allowed, remaining: Math.max(0, max - row.count) };
}

async function consumeRateLimit({ scope, identity, max, windowMs, now = new Date() }) {
    if (typeof scope !== 'string' || !scope || typeof identity !== 'string' || !identity) {
        throw new TypeError('Rate limit scope and identity are required');
    }
    if (!Number.isInteger(max) || max < 1 || !Number.isInteger(windowMs) || windowMs < 1000) {
        throw new TypeError('Rate limit policy is invalid');
    }

    const id = bucketId(scope, identity, now, windowMs);
    const windowStart = Math.floor(now.getTime() / windowMs) * windowMs;
    if (localScopes.has(scope)) {
        const result = countLocal(id, max, windowStart, windowStart + windowMs, now.getTime());
        if (result) return result;
    }
    const expiresAt = new Date(windowStart + windowMs * 2);

    try {
        const bucket = await RateLimitBucket.findOneAndUpdate(
            { _id: id, count: { $lt: max } },
            { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
            { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
        ).lean();
        return { allowed: Boolean(bucket), remaining: bucket ? Math.max(0, max - bucket.count) : 0 };
    } catch (error) {
        if (error?.code === 11000) {
            // A concurrent first request can win the deterministic-id insert.
            // Retry as a conditional non-upsert before deciding the bucket is full.
            const bucket = await RateLimitBucket.findOneAndUpdate(
                { _id: id, count: { $lt: max } },
                { $inc: { count: 1 } },
                { returnDocument: 'after' }
            ).lean();
            return { allowed: Boolean(bucket), remaining: bucket ? Math.max(0, max - bucket.count) : 0 };
        }
        throw error;
    }
}

async function enforceRateLimit(res, policy) {
    const result = await consumeRateLimit(policy);
    if (result.allowed) return true;
    res.setHeader('Retry-After', String(Math.ceil(policy.windowMs / 1000)));
    res.status(429).json({ success: false, error: 'Too many requests. Please try again later.' });
    return false;
}

async function clearRateLimit({ scope, identity, windowMs, now = new Date() }) {
    if (typeof scope !== 'string' || !scope || typeof identity !== 'string' || !identity) {
        throw new TypeError('Rate limit scope and identity are required');
    }
    if (!Number.isInteger(windowMs) || windowMs < 1000) {
        throw new TypeError('Rate limit policy is invalid');
    }
    const id = bucketId(scope, identity, now, windowMs);
    if (localScopes.has(scope)) {
        const start = Math.floor(now.getTime() / windowMs) * windowMs;
        if (local.delete(id) || start > overflowAt) return;
    }
    await RateLimitBucket.deleteOne({ _id: id });
}

module.exports = {
    bucketId,
    clientAddress,
    requestIdentity,
    consumeRateLimit,
    enforceRateLimit,
    clearRateLimit
};
