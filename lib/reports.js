'use strict';

const { createHash, randomUUID } = require('node:crypto');
const { isObjectIdOrHexString } = require('mongoose');
const { clearRateLimit, consumeRateLimit, requestIdentity } = require('./distributed-rate-limit');
const Bucket = require('./models/RateLimitBucket');
const User = require('./models/User');
const Comment = require('./models/Comment');
const ChatMessage = require('./models/ChatMessage');
const Setting = require('./models/SiteSetting');
const { contactIn } = require('../astro/src/lib/contact.mjs');
const { isOwnerAccount, ownerFilter } = require('./admin');
const { publicName } = require('./moderation');
const { guestMark, reportSession } = require('./community-serializer');
const { changed, descendants, refresh } = require('./threads');
const { tell, forgetPosts, forgetAccount } = require('./news');

// One rolling window across both kinds of post. Keep only three timestamps and an expiring digest.
async function allowed(req, actor, undo) {
    const _id = createHash('sha256').update((undo ? 'unreports:' : 'reports:') + requestIdentity(req, actor?._id)).digest('hex');
    const now = Date.now();
    const windowMs = 600000;
    const bucket = await Bucket.collection.findOneAndUpdate({ _id }, [
        { $set: { times: { $filter: { input: { $ifNull: ['$times', []] }, cond: { $gt: ['$$this', now - windowMs] } } } } },
        { $set: { allowed: { $lt: [{ $size: '$times' }, 3] }, expiresAt: new Date(now + windowMs) } },
        { $set: { times: { $cond: ['$allowed', { $concatArrays: ['$times', [now]] }, '$times'] } } }
    ], { upsert: true, returnDocument: 'after', includeResultMetadata: false });
    return bucket.allowed;
}

const accounts = { $ifNull: ['$reports.accounts', []] };
const size = { $size: accounts };
const reviewed = { $ifNull: ['$reports.reviewed', 0] };

// The match, distinct account and visibility decision are one atomic document update.
// Keep records a boundary. Only the unreviewed suffix can be withdrawn.
const marks = { $ifNull: ['$reports.guestMarks', []] };
// Flat game comments also count distinct guest reports. The owner's review never votes.
const outstanding = { $subtract: [size, reviewed] };
const hides = { $gte: [{ $add: [outstanding, { $cond: [
    { $eq: ['$targetType', 'game'] }, { $ifNull: ['$reports.guests', 0] }, 0
] }] }, 3] };
function changedGame(post) {
    if (post?.targetType === 'game') require('./game-comments').invalidate(post.topic);
}
async function report(Model, id, actor, mark, from = actor) {
    const who = actor?._id;
    const post = await Model.findOneAndUpdate({
        _id: id, isHidden: { $ne: true }, ...(Model === ChatMessage && { isDeleted: { $ne: true } }),
        ...(who ? { 'reports.accounts': { $ne: who } } : { 'reports.guestMarks': { $ne: mark } })
    }, [
        { $set: {
            'reports.pending': true,
            ...(who ? { 'reports.accounts': { $concatArrays: [accounts, [who]] } }
                : { 'reports.guestMarks': { $concatArrays: [marks, [mark]] }, 'reports.guests': { $add: [{ $ifNull: ['$reports.guests', 0] },
                    from ? { $cond: [{ $eq: ['$targetType', 'game'] }, 0, 1] } : 1] } })
        } },
        { $set: { isHidden: hides } }
    ], { updatePipeline: true, returnDocument: 'after' }).lean();
    if (!post) return;
    changedGame(post);
    if (post.isHidden) await hide(Model, post);
    try {
        const owners = await User.find(ownerFilter()).select('username createdAt').lean();
        const reportId = randomUUID();
        for (const owner of owners.filter(isOwnerAccount)) {
            if (String(owner._id) !== String(from?._id)) await tell('report', { to: owner._id, reportId });
        }
    } catch {
        console.warn('Report notice unavailable');
    }
}

// Check membership and recompute the queue and visibility in the same write as removal.
// A review that wins the race, including a staff hide, can never be reversed here.
async function withdraw(Model, id, actor, mark, owner) {
    const who = actor?._id;
    if (!who && !mark) return false;
    const pending = { $subtract: [size, reviewed] };
    const contact = { $and: ['$reports.contact', { $not: ['$reports.kept'] }] };
    const post = await Model.findOneAndUpdate({
        _id: id, 'reports.pending': true, ...(Model === ChatMessage && { isDeleted: { $ne: true } }),
        ...(who ? { $expr: { $gte: [{ $indexOfArray: [accounts, who] }, reviewed] } } : { 'reports.guestMarks': mark })
    }, [
        { $set: who ? {
            'reports.accounts': { $filter: { input: accounts, cond: { $ne: ['$$this', who] } } }
        } : {
            'reports.guestMarks': { $filter: { input: marks, cond: { $ne: ['$$this', mark] } } },
            'reports.guests': { $subtract: ['$reports.guests', owner ? { $cond: [{ $eq: ['$targetType', 'game'] }, 0, 1] } : 1] }
        } },
        { $set: {
            'reports.pending': { $or: [contact, { $gt: [pending, 0] }, { $gt: ['$reports.guests', 0] }] },
            isHidden: { $or: [contact, hides] }
        } }
    ], { updatePipeline: true, returnDocument: 'before' }).lean();
    changedGame(post);
    if (post?.isHidden && (!post.reports.contact || post.reports.kept)) {
        if (post.parentId) await changed(Model, post);
        else await refresh(Model, post._id);
    }
    return Boolean(post);
}

async function hide(Model, post) {
    const children = await descendants(Model, [post._id], '_id');
    await changed(Model, post, [post._id, ...children.map(child => child._id)]);
}

async function review(Model, id, keep) {
    const post = await Model.findOneAndUpdate({ _id: id, 'reports.pending': true,
        ...(Model === ChatMessage && { isDeleted: { $ne: true } })
    }, [{ $set: {
        isHidden: !keep, 'reports.pending': false, 'reports.kept': keep, 'reports.guests': 0, 'reports.guestMarks': [], 'reports.reviewed': size
    } }], { updatePipeline: true, returnDocument: 'after' }).lean();
    if (!post) return;
    changedGame(post);
    if (keep && !post.parentId) await refresh(Model, post._id);
    else if (keep) await changed(Model, post);
    else await hide(Model, post);
}

async function reported() {
    const result = [];
    for (const Model of [Comment, ChatMessage]) {
        const posts = await Model.find({ 'reports.pending': true })
            .select('content isAnonymous authorId reports updatedAt').sort({ updatedAt: -1 }).limit(100).lean();
        const ids = posts.filter(post => !post.isAnonymous).map(post => post.authorId);
        const users = ids.length ? await User.find({ _id: { $in: ids } })
            .select('username displayName profileAnimal requiresUsernameChange').lean() : [];
        const byId = new Map(users.map(user => [String(user._id), publicName(user)]));
        for (const post of posts) {
            const { accounts = [], reviewed = 0, guests = 0 } = post.reports;
            result.push({
                id: post._id, type: Model === Comment ? 'comment' : 'chat', content: post.content,
                writer: post.isAnonymous ? 'Somebody' : byId.get(String(post.authorId)) || 'Somebody',
                ...(post.reports.contact && !post.reports.kept && { reason: 'May hold contact details' }),
                count: accounts.length - reviewed + guests, at: post.updatedAt
            });
        }
    }
    return result.sort((a, b) => b.at - a.at);
}

async function handle(req, res, actor) {
    const action = req.query.action;
    const undo = action === 'unreport';
    if (!undo && action !== 'report' && !isOwnerAccount(actor)) return res.status(403).json({ success: false });
    if (req.method !== (action === 'reported' ? 'GET' : 'POST')) return res.status(405).json({ success: false });
    if (action === 'reported') return res.status(200).json({ success: true, data: await reported(), contactHidden: (await progress())?.hidden || 0 });
    const { id, type, decision } = req.body || {};
    const Model = type === 'comment' ? Comment : type === 'chat' ? ChatMessage : null;
    if (!Model || !isObjectIdOrHexString(id)) return res.status(400).json({ success: false });
    if (action === 'report' || undo) {
        // Same limit, separate allowance so the third report can still be undone.
        if (!await allowed(req, actor, undo)) return res.status(429).json({ success: false, error: 'Please wait a few minutes before reporting again.' });
        // The owner decides with Keep and Hide. Their own report puts a post on the list and never counts toward hiding it.
        const voter = isOwnerAccount(actor) ? null : actor;
        let session = !voter && (actor ? String(actor._id) : reportSession(req));
        if (!actor && !session && !undo) {
            session = randomUUID();
            res.setHeader?.('Set-Cookie', 'absReport=' + session + '; Path=/api; HttpOnly; Secure; SameSite=Strict');
        }
        const mark = session && guestMark(session, id);
        // Three guests can hide a game comment. One phone is one of them, however many tabs it opens.
        const once = !actor && { scope: 'reported', identity: requestIdentity(req) + ':' + id, max: 1, windowMs: 86400000 };
        if (undo) {
            if (!await withdraw(Model, id, voter, mark, actor && !voter)) return res.status(409).json({ success: false, error: 'No open report found.' });
            if (once) await clearRateLimit(once);
        } else if (!once || (await consumeRateLimit(once)).allowed) {
            try { await report(Model, id, voter, mark, actor); } catch (error) {
                if (once) await clearRateLimit(once);
                throw error;
            }
        }
    } else {
        if (!['keep', 'hide'].includes(decision)) return res.status(400).json({ success: false });
        await review(Model, id, decision === 'keep');
    }
    return res.status(200).json({ success: true });
}

async function removeAccount(id, ownComments, ownMessages, deleted) {
    require('./game-comments').invalidate();
    await forgetAccount(id);
    if (deleted.length) await forgetPosts(deleted);
    for (const [Model, posts] of [[Comment, ownComments], [ChatMessage, ownMessages]]) {
        for (const parent of new Set(posts.map(row => row.parentId?.toString()).filter(Boolean))) {
            await changed(Model, { parentId: parent });
        }
        await Model.updateMany({ 'reports.accounts': id }, [{ $set: {
            'reports.accounts': { $filter: { input: accounts, cond: { $ne: ['$$this', id] } } },
            'reports.reviewed': { $cond: [{ $lt: [{ $indexOfArray: [accounts, id] }, reviewed] }, { $subtract: [reviewed, 1] }, reviewed] }
        } }], { updatePipeline: true, timestamps: false });
    }
}

// The post carries its own mark so a stop between hiding it and saving the
// cursor cannot lose or double count it. No text goes into the checkpoint.
const scan = 'contact-posts';
async function progress() {
    return (await Setting.findById(scan).lean())?.value;
}

async function contactBatch(limit = 25) {
    const state = await progress();
    if (state?.done) return true;
    const { chat = false, after, hidden = 0, step = 0 } = state || {};
    const Model = chat ? ChatMessage : Comment;
    const rows = await Model.find(after ? { _id: { $gt: after } } : {})
        .select('content parentId reports.contact reports.pending reports.kept isHidden targetType topic').sort({ _id: 1 }).limit(limit).lean();
    let count = hidden;
    for (let post of rows) {
        if (!post.reports?.contact) {
            if (post.isHidden || post.reports?.kept || !contactIn(post.content)) continue;
            post = await Model.findOneAndUpdate({
                _id: post._id, content: post.content, isHidden: { $ne: true },
                ...(chat && { isDeleted: { $ne: true } }), 'reports.kept': { $ne: true }
            }, { $set: { isHidden: true, 'reports.pending': true, 'reports.contact': true } },
            { returnDocument: 'after', timestamps: false }).lean();
            // Another server or a reviewer got here first. Read the same batch again.
            if (!post) return false;
        }
        count++;
        if (post.isHidden && post.reports.pending) {
            changedGame(post);
            await hide(Model, post);
        }
    }
    const value = { step: step + 1, hidden: count, chat: chat || !rows.length,
        done: chat && !rows.length, ...(rows.length && { after: String(rows.at(-1)._id) }) };
    // During a rolling restart only the first copy can advance this step.
    await Setting.updateOne({ _id: scan, 'value.step': state ? step : { $exists: false } },
        { $set: { value } }, { upsert: !state });
    return value.done;
}

function startContactScan() {
    const later = () => setTimeout(async () => {
        try {
            if (await contactBatch()) return;
        } catch {
            console.warn('Post check paused. Will retry.');
        }
        later();
    }, 30000).unref();
    later();
}

module.exports = { handle, removeAccount, contactBatch, startContactScan };
