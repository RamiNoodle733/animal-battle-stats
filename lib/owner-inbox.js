'use strict';

// A dedicated inbox. No player, staff, activity or public chat data enters it.
// Only a signed-in site owner can start a message. The paired receiver can
// fetch pending messages and attach one reply, never sign in or act as staff.
const { createHash, createPublicKey, verify } = require('node:crypto');
const mongoose = require('mongoose');
const { AdminError, isOwnerAccount } = require('./admin');

// Public verification key only. Set ABS_INBOX_PUBLIC_KEY to 'off' to unpair
// the receiver, or to a replacement Ed25519 SPKI (base64) to rotate it.
const publicKey = 'MCowBQYDK2VwAyEAPxEqO190Ma5vFsyNZLV4E66Untjn2X29CFxqQFYPyYs=';
const protocol = 'animalbattlestats.com/owner-inbox/v1\n';
const inbox = () => mongoose.connection.db.collection('ownerInbox');
const state = () => mongoose.connection.db.collection('ownerInboxState');
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function messageText(value) {
    if (typeof value !== 'string' || !value.trim() || value.length > 2000 || value.includes('\0')) {
        throw new AdminError(400, 'Enter a message of up to 2,000 characters.');
    }
    return value.trim();
}

async function ownerInbox(actor, body) {
    if (actor?.role !== 'admin' || !isOwnerAccount(actor)) throw new AdminError(403, 'Owner only');
    const owner = String(actor._id);
    if (body) {
        if (typeof body.id !== 'string' || !idPattern.test(body.id)) throw new AdminError(400, 'Invalid message ID');
        const text = messageText(body.text);
        const _id = createHash('sha256').update(owner + ':' + body.id).digest('hex');
        // A timed-out send can be retried. Reusing an ID cannot edit the note.
        try {
            await inbox().updateOne({ _id, owner, text }, {
                $setOnInsert: { id: body.id, createdAt: new Date(), reply: null }
            }, { upsert: true });
        } catch (error) {
            if (error.code === 11000) throw new AdminError(409, 'Message ID already in use.');
            throw error;
        }
    }
    const [messages, receiver] = await Promise.all([
        inbox().find({ owner }, { projection: { _id: 0, id: 1, text: 1, createdAt: 1, reply: 1, repliedAt: 1 } })
            .sort({ createdAt: -1, _id: -1 }).limit(50).toArray(),
        state().findOne({ _id: 'receiver' }, { projection: { checkedAt: 1 } })
    ]);
    return { messages, checkedAt: receiver?.checkedAt || null };
}

function openPacket(req) {
    const key = process.env.ABS_INBOX_PUBLIC_KEY || publicKey;
    const signature = /^Bearer ([\w-]{86})$/.exec(req.headers?.authorization || '');
    const packet = req.body?.packet;
    if (key === 'off' || !signature || typeof packet !== 'string' || packet.length > 16000) return null;
    try {
        const receiver = createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' });
        if (receiver.asymmetricKeyType !== 'ed25519' ||
            !verify(null, Buffer.from(protocol + packet), receiver, Buffer.from(signature[1], 'base64url'))) return null;
        const data = JSON.parse(packet);
        if (!Number.isSafeInteger(data?.at) || Math.abs(Date.now() - data.at) > 90000) return null;
        return data;
    } catch {
        return null;
    }
}

async function receiverInbox(packet) {
    if (!['pending', 'reply'].includes(packet.op)) throw new AdminError(400, 'Unknown operation');
    // A single receiver. Atomically reject replayed or older signed requests.
    try {
        await state().updateOne({ _id: 'receiver', lastAt: { $lt: packet.at } },
            { $set: { lastAt: packet.at } }, { upsert: true });
    } catch (error) {
        if (error.code === 11000) throw new AdminError(409, 'Expired request');
        throw error;
    }
    if (packet.op === 'pending') {
        const checkedAt = new Date();
        const messages = await inbox().find({ reply: null }, { projection: { text: 1, createdAt: 1 } })
            .sort({ createdAt: 1, _id: 1 }).limit(20).toArray();
        await state().updateOne({ _id: 'receiver' }, { $max: { checkedAt } });
        return { checkedAt, messages: messages.map(({ _id, text, createdAt }) => ({ ref: _id, text, createdAt })) };
    }
    if (typeof packet.ref !== 'string' || !/^[a-f0-9]{64}$/.test(packet.ref)) throw new AdminError(400, 'Invalid reference');
    const reply = messageText(packet.text);
    const _id = packet.ref;
    await inbox().updateOne({ _id, reply: null }, { $set: { reply, repliedAt: new Date() } });
    // A repeat of an identical reply gets its original receipt. Never replace a reply.
    const result = await inbox().findOne({ _id, reply }, { projection: { repliedAt: 1 } });
    if (!result) throw new AdminError(409, 'Missing or already answered');
    return { ref: _id, repliedAt: result.repliedAt };
}

module.exports = { ownerInbox, openPacket, receiverInbox };
