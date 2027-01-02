/**
 * API Route: /api/chat
 * Handles community general chat messages AND community feed
 * Now supports replies, voting, and proper threading like comments
 * 
 * GET /api/chat - Get chat messages (with replies nested)
 * GET /api/chat?feed=true - Get all comments feed
 * POST /api/chat - Send chat message or reply
 * PATCH /api/chat - Vote on a message (up/down)
 * DELETE /api/chat - Delete chat message
 */

const { connectToDatabase } = require('../lib/mongodb');
const ChatMessage = require('../lib/models/ChatMessage');
const Comment = require('../lib/models/Comment');
const { findAnimal } = require('../lib/canonical-animals');
const { getCanonicalAnimalImage } = require('../lib/animal-images');
const { getAuthUser, authorizeRequest } = require('../lib/auth');
const { recordSiteEvent } = require('../lib/site-events');
const { maskBlockedTerms, publicName } = require('../lib/moderation');
const { isMuted, isStaff } = require('../lib/admin');
const { setCorsHeaders } = require('../lib/cors');
const { enforceRateLimit, requestIdentity } = require('../lib/distributed-rate-limit');
const { dayIndex, qualifiesForReplyGoal } = require('../lib/economy');
const { awardUserReward } = require('../lib/rewards');
const mongoose = require('mongoose');
const { buildAtomicVotePipeline } = require('../lib/atomic-vote');
const { reportSession, publicPosts, serializeCommunityItem, PERSON_FIELDS, publicPerson } = require('../lib/community-serializer');
const threads = require('../lib/threads');
const { tell } = require('../lib/news');
const { enforceRequestSecurity } = require('../lib/request-security');
const { contactIn, postWarning } = require('../astro/src/lib/contact.mjs');
const { collectDescendantIds } = require('../lib/community-tree');

function boundedInteger(value, fallback, min, max) {
    if (value === undefined) return fallback;
    if (!['string', 'number'].includes(typeof value) || String(value).trim() === '') return null;
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : null;
}

module.exports = async function handler(req, res) {
    setCorsHeaders(req, res, {
        methods: 'GET, POST, PATCH, DELETE, OPTIONS',
        credentials: true
    });
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (!enforceRequestSecurity(req, res, { maxBodyBytes: 16 * 1024 })) return;
    if (['POST', 'PUT', 'PATCH'].includes(req.method) && contactIn(req.body?.content)) {
        return res.status(400).json({ success: false, error: postWarning });
    }

    try {
        await connectToDatabase();

        // Check if this is a feed request
        if (req.query.feed === 'true' && req.method === 'GET') {
            return await handleGetFeed(req, res);
        }

        switch (req.method) {
            case 'GET':
                return await handleGet(req, res);
            case 'POST':
                return await handlePost(req, res);
            case 'PATCH':
                return await handlePatch(req, res);
            case 'DELETE':
                return await handleDelete(req, res);
            default:
                return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
    } catch (error) {
        console.error('Chat API Error:', error);
        return res.status(500).json({ success: false, error: 'Internal server error' });
    }
};

// Both Community lists use the same root order and visible reply tree.
async function handleGetFeed(req, res) {
    const limit = boundedInteger(req.query.limit, 50, 1, 100);
    const skip = boundedInteger(req.query.skip, 0, 0, 10000);
    if (limit === null || skip === null) return res.status(400).json({ success: false, error: 'Invalid pagination' });
    const filter = { targetType: { $ne: 'game' } };
    const selected = await threads.roots(Comment, filter, { limit, skip });
    const data = await threads.discussion(Comment, selected, getAuthUser(req)?.id, {}, reportSession(req));
    for (const row of data) {
        row.animalImage = row.animalName ? getCanonicalAnimalImage(row.animalName, findAnimal(row.animalName)?.image || null) : null;
    }
    const total = await Comment.countDocuments({ ...filter, parentId: null, isHidden: { $ne: true } });
    return res.status(200).json({ success: true, count: data.length, total, hasMore: skip + data.length < total, data });
}

async function handleGet(req, res) {
    const { before, thread } = req.query;
    const limit = boundedInteger(req.query.limit, 50, 1, 100);
    if (limit === null) return res.status(400).json({ success: false, error: 'Invalid limit' });
    const cursor = before ? new Date(before) : null;
    if (cursor && Number.isNaN(cursor.getTime())) return res.status(400).json({ success: false, error: 'Invalid before cursor' });
    if (thread && !mongoose.isObjectIdOrHexString(thread)) return res.status(400).json({ success: false, error: 'Invalid thread' });
    const page = { path: thread && await threads.ancestry(ChatMessage, thread) };
    const selected = thread ? page.path.slice(-1)
        : await threads.roots(ChatMessage, {}, { limit, before: cursor });
    if (thread && !selected.length) return res.status(404).json({ success: false, error: 'Post unavailable' });
    const data = await threads.discussion(ChatMessage, selected, getAuthUser(req)?.id, page, reportSession(req));
    return res.status(200).json({ success: true, count: data.length, data, truncated: Boolean(page.truncated) });
}

// POST: Send a new chat message or reply
async function handlePost(req, res) {
    const user = getAuthUser(req);
    if (!user) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    if (!await enforceRateLimit(res, {
        scope: 'chat-post',
        identity: requestIdentity(req, user.id),
        max: 12,
        windowMs: 10 * 60 * 1000
    })) return;

    const { content, parentId, isAnonymous } = req.body || {};
    if (isAnonymous !== undefined && typeof isAnonymous !== 'boolean') return res.status(400).json({ success: false, error: 'isAnonymous must be true or false' });

    if (typeof content !== 'string' || content.trim().length === 0) {
        return res.status(400).json({ success: false, error: 'Message content required' });
    }

    if (content.length > 500) {
        return res.status(400).json({ success: false, error: 'Message too long (max 500 characters)' });
    }
    if (parentId && !mongoose.isValidObjectId(parentId)) return res.status(400).json({ success: false, error: 'Invalid parent message ID' });

    const trimmedContent = content.trim();
    const publicContent = maskBlockedTerms(trimmedContent);

    // Get user's profile info for display
    const User = require('../lib/models/User');
    const userDoc = await User.findById(user.id).select(PERSON_FIELDS + ' mutedUntil');
    if (isMuted(userDoc)) {
        return res.status(403).json({ success: false, error: 'You can\'t post in chat right now.' });
    }

    let qualifyingReply = false;
    let path;
    // If this is a reply, verify parent exists
    if (parentId) {
        path = await threads.ancestry(ChatMessage, parentId);
        const parent = path[0];
        if (!parent) {
            return res.status(404).json({ success: false, error: 'Parent message not found' });
        }
        qualifyingReply = publicContent === trimmedContent && qualifiesForReplyGoal(parent, user.id, publicContent);
    }

    const message = await ChatMessage.create({
        content: publicContent,
        authorId: user.id,
        authorUsername: publicName(userDoc || user),
        profileAnimal: userDoc?.profileAnimal || null,
        isAnonymous: Boolean(isAnonymous),
        parentId: parentId || null,
        upvotes: [],
        downvotes: []
    });

    // One eligible Arena reply per player day. Extra posts cannot farm the reply cap.
    if (path) await threads.replied(ChatMessage, path, message);
    let reward = null;
    if (qualifyingReply) {
        const now = Date.now();
        try {
            const result = await awardUserReward({
                userId: user.id, action: 'reply', sourceId: `arena:${dayIndex(now)}`, qualifyingReply, now
            });
            if (result.awarded) reward = result;
        } catch (error) {
            console.error('Arena reward failed:', error.message);
        }
    }

    // Record the chat message in the site's event log
    if (isAnonymous && reward) delete reward.claimKey;
    const msgType = parentId ? 'chat_reply' : 'chat_message';
    await recordSiteEvent(msgType, {
        user: isAnonymous ? 'Somebody' : publicName(userDoc || user),
        content: publicContent
    }, req);

    return res.status(201).json({
        success: true,
        reward,
        data: (await publicPosts([{ ...serializeCommunityItem(message, { viewerId: user.id, person: { ...publicPerson(userDoc), ...(await require('../lib/week-winner').medals())(userDoc) } }), replies: [] }]))[0]
    });
}

// PATCH: Vote on a message (up/down)
async function handlePatch(req, res) {
    const user = getAuthUser(req);
    if (!user) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    if (!await enforceRateLimit(res, {
        scope: 'chat-vote',
        identity: requestIdentity(req, user.id),
        max: 60,
        windowMs: 5 * 60 * 1000
    })) return;

    const { messageId, voteType } = req.body || {};

    if (!messageId) {
        return res.status(400).json({ success: false, error: 'Message ID required' });
    }
    if (!mongoose.isValidObjectId(messageId)) return res.status(400).json({ success: false, error: 'Invalid message ID' });

    if (!['up', 'down', 'clear'].includes(voteType)) {
        return res.status(400).json({ success: false, error: 'Invalid vote type' });
    }

    const userId = user.id;
    const message = await ChatMessage.findOneAndUpdate(
        { _id: messageId, isHidden: { $ne: true }, isDeleted: { $ne: true } },
        buildAtomicVotePipeline({ userId: new mongoose.Types.ObjectId(userId), vote: voteType }),
        { returnDocument: 'after', updatePipeline: true }
    );
    if (!message) return res.status(404).json({ success: false, error: 'Message not found' });

    await tell('agree', { post: message, from: user.id, chat: true });
    const score = message.upvotes.length - message.downvotes.length;

    return res.status(200).json({
        success: true,
        data: {
            _id: message._id,
            upvotes: message.upvotes.length,
            downvotes: message.downvotes.length,
            score,
            userVote: voteType === 'clear' ? null : voteType
        }
    });
}

// DELETE: Delete a message (admin/mod only or own message)
async function handleDelete(req, res) {
    const authorization = await authorizeRequest(req);
    if (!authorization.ok) {
        return res.status(authorization.status).json({ success: false, error: authorization.error });
    }
    const user = authorization.auth;

    const { messageId } = req.query;

    if (!messageId) {
        return res.status(400).json({ success: false, error: 'Message ID required' });
    }
    if (!mongoose.isValidObjectId(messageId)) return res.status(400).json({ success: false, error: 'Invalid message ID' });

    const message = await ChatMessage.findById(messageId);
    if (!message) {
        return res.status(404).json({ success: false, error: 'Message not found' });
    }

    // Check if user owns the message or is admin/mod
    const isOwner = message.authorId?.toString() === user.id;
    const isAdminOrMod = isStaff(authorization.user);

    if (!isOwner && !isAdminOrMod) {
        return res.status(403).json({ success: false, error: 'Not authorized to delete this message' });
    }

    const descendants = await collectDescendantIds(messageId, (parentIds) => (
        ChatMessage.find({ parentId: { $in: parentIds } }).select('_id').lean()
    ));
    await ChatMessage.updateMany(
        { _id: { $in: [messageId, ...descendants] } },
        { $set: { isDeleted: true, deletedBy: user.id } }
    );

    await threads.changed(ChatMessage, message, [messageId, ...descendants]);
    return res.status(200).json({
        success: true,
        message: 'Message deleted'
    });
}
