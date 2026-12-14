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
const { isMuted } = require('../lib/admin');
const { setCorsHeaders } = require('../lib/cors');
const { enforceRateLimit, requestIdentity } = require('../lib/distributed-rate-limit');
const { dayIndex, qualifiesForReplyGoal } = require('../lib/economy');
const { awardUserReward } = require('../lib/rewards');
const mongoose = require('mongoose');
const { buildAtomicVotePipeline } = require('../lib/atomic-vote');
const { serializeCommunityItem } = require('../lib/community-serializer');
const { publicProfileUrl } = require('../lib/player-profile');
const { enforceRequestSecurity } = require('../lib/request-security');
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

// Helper: Build message tree with replies
function buildMessageTree(messages, userMap, viewerId, canModerate) {
    const messageMap = {};
    const rootMessages = [];
    
    // First pass: create map and update user data
    messages.forEach(m => {
        let message = m.toObject ? m.toObject() : { ...m };
        message.replies = [];
        
        // Update with current user data
        const authorId = message.authorId?.toString();
        const currentUser = authorId ? userMap[authorId] : null;
        if (currentUser) {
            message.authorUsername = currentUser.displayName || message.authorUsername;
            message.profileAnimal = currentUser.profileAnimal ?? message.profileAnimal;
        }
        message = serializeCommunityItem(message, { viewerId, canModerate, profileUrl: currentUser?.profileUrl });
        
        messageMap[message._id.toString()] = message;
    });
    
    // Second pass: build tree and attach parent context
    Object.values(messageMap).forEach((message) => {
        if (message.parentId) {
            const parent = messageMap[message.parentId.toString()];
            if (parent) {
                message.parentContent = parent.content || null;
                message.parentUsername = parent.isAnonymous ? 'Anonymous' : parent.authorUsername || null;
                parent.replies.push(message);
            }
        } else {
            rootMessages.push(message);
        }
    });
    
    // Sort replies by createdAt ascending
    Object.values(messageMap).forEach(msg => {
        if (msg.replies.length > 0) {
            msg.replies.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        }
    });
    
    rootMessages.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return rootMessages;
}

async function fetchReplyDescendants(rootIds) {
    if (!Array.isArray(rootIds) || rootIds.length === 0) return [];

    const seen = new Set(rootIds.map(id => id.toString()));
    const descendants = [];
    let frontier = [...rootIds];

    while (frontier.length > 0) {
        const batch = await ChatMessage.find({ parentId: { $in: frontier } })
            .sort({ createdAt: 1 })
            .lean();

        if (!batch.length) {
            break;
        }

        const nextFrontier = [];
        batch.forEach((message) => {
            const messageId = message._id.toString();
            if (seen.has(messageId)) return;

            seen.add(messageId);
            descendants.push(message);
            nextFrontier.push(message._id);
        });

        frontier = nextFrontier;
    }

    return descendants;
}

// GET: Get community feed (all comments)
async function handleGetFeed(req, res) {
    const limit = boundedInteger(req.query.limit, 50, 1, 100);
    const skip = boundedInteger(req.query.skip, 0, 0, 10000);
    if (limit === null || skip === null) return res.status(400).json({ success: false, error: 'Invalid pagination' });
    const User = require('../lib/models/User');

    // Get all root comments (not replies) sorted by newest first
    const comments = await Comment.find({
        isHidden: false,
        parentId: null
    })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean();

    // Collect all author IDs (including replies we'll fetch later)
    const allAuthorIds = new Set(comments.map(c => c.authorId?.toString()).filter(Boolean));

    // Get reply counts and latest replies for each comment
    const commentsWithReplies = await Promise.all(comments.map(async (comment) => {
        const replyCount = await Comment.countDocuments({
            parentId: comment._id,
            isHidden: false
        });

        const replies = await Comment.find({
            parentId: comment._id,
            isHidden: false
        })
            .sort({ createdAt: 1 })
            .lean();

        // Add reply author IDs
        replies.forEach(r => {
            if (r.authorId) allAuthorIds.add(r.authorId.toString());
        });

        const score = (comment.upvotes?.length || 0) - (comment.downvotes?.length || 0);

        let animalImage = null;
        if (comment.targetType === 'animal' && comment.animalName) {
            const animal = findAnimal(comment.animalName);
            animalImage = getCanonicalAnimalImage(comment.animalName, animal?.image || null);
        }

        return {
            comment,
            score,
            replyCount,
            replies,
            animalImage
        };
    }));

    // Fetch current user data for all authors
    const viewer = getAuthUser(req);
    if (viewer?.id) allAuthorIds.add(viewer.id);
    const users = await User.find({ _id: { $in: [...allAuthorIds] } })
        .select('_id displayName username profileAnimal role requiresUsernameChange')
        .lean();
    
    const userMap = {};
    users.forEach(u => {
        userMap[u._id.toString()] = {
            displayName: publicName(u),
            username: u.username,
            profileUrl: publicProfileUrl(u),
            profileAnimal: u.profileAnimal
        };
    });
    const viewerRecord = viewer?.id ? users.find((u) => u._id.toString() === viewer.id) : null;
    const canModerate = ['admin', 'moderator'].includes(viewerRecord?.role);

    // Update comments and replies with current user data
    const finalComments = commentsWithReplies.map(({ comment, score, replyCount, replies, animalImage }) => {
        const authorId = comment.authorId?.toString();
        const currentUser = authorId ? userMap[authorId] : null;
        
        return serializeCommunityItem({
            ...comment,
            authorUsername: currentUser?.displayName || comment.authorUsername,
            profileAnimal: currentUser?.profileAnimal ?? comment.profileAnimal,
            score,
            replyCount,
            replies: replies.map(r => {
                const replyAuthorId = r.authorId?.toString();
                const replyUser = replyAuthorId ? userMap[replyAuthorId] : null;
                return serializeCommunityItem({
                    ...r,
                    authorUsername: replyUser?.displayName || r.authorUsername,
                    profileAnimal: replyUser?.profileAnimal ?? r.profileAnimal,
                }, { viewerId: viewer?.id, canModerate, profileUrl: replyUser?.profileUrl });
            }),
            animalImage
        }, { viewerId: viewer?.id, canModerate, profileUrl: currentUser?.profileUrl });
    });

    const totalCount = await Comment.countDocuments({
        isHidden: false,
        parentId: null
    });

    return res.status(200).json({
        success: true,
        count: finalComments.length,
        total: totalCount,
        hasMore: skip + finalComments.length < totalCount,
        data: finalComments
    });
}

// GET: Get recent chat messages with nested replies
async function handleGet(req, res) {
    const { before } = req.query;
    const limit = boundedInteger(req.query.limit, 50, 1, 100);
    if (limit === null) return res.status(400).json({ success: false, error: 'Invalid limit' });
    const User = require('../lib/models/User');

    const query = { parentId: null }; // Only get root messages
    
    // For pagination - get messages before a certain timestamp
    if (before) {
        const beforeDate = new Date(before);
        if (Number.isNaN(beforeDate.getTime())) return res.status(400).json({ success: false, error: 'Invalid before cursor' });
        query.createdAt = { $lt: beforeDate };
    }

    // Get root messages
    const rootMessages = await ChatMessage.find(query)
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();

    // Fetch replies at all depths for the selected root messages
    const rootIds = rootMessages.map(m => m._id);
    const replies = await fetchReplyDescendants(rootIds);

    // Combine all messages
    const allMessages = [...rootMessages, ...replies];

    // Fetch current user data for all message authors
    const viewer = getAuthUser(req);
    const authorIds = [...new Set(allMessages.map(m => m.authorId?.toString()).filter(Boolean))];
    if (viewer?.id && !authorIds.includes(viewer.id)) authorIds.push(viewer.id);
    const users = await User.find({ _id: { $in: authorIds } })
        .select('_id displayName username profileAnimal role requiresUsernameChange')
        .lean();
    
    const userMap = {};
    users.forEach(u => {
        userMap[u._id.toString()] = {
            displayName: publicName(u),
            username: u.username,
            profileUrl: publicProfileUrl(u),
            profileAnimal: u.profileAnimal
        };
    });

    // Build tree structure
    const viewerRecord = viewer?.id ? users.find((u) => u._id.toString() === viewer.id) : null;
    const canModerate = ['admin', 'moderator'].includes(viewerRecord?.role);
    const tree = buildMessageTree(allMessages, userMap, viewer?.id, canModerate);

    // Keep newest first (reverse chronological)
    // tree.reverse(); // Removed - newest messages should be at top

    return res.status(200).json({
        success: true,
        count: tree.length,
        data: tree
    });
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
    const userDoc = await User.findById(user.id).select('username displayName profileAnimal requiresUsernameChange mutedUntil');
    if (isMuted(userDoc)) {
        return res.status(403).json({ success: false, error: 'You can\'t post in chat right now.' });
    }

    let qualifyingReply = false;
    // If this is a reply, verify parent exists
    if (parentId) {
        const parent = await ChatMessage.findById(parentId);
        if (!parent) {
            return res.status(404).json({ success: false, error: 'Parent message not found' });
        }
        qualifyingReply = publicContent === trimmedContent && qualifiesForReplyGoal(parent, user.id, publicContent);
    }

    const message = await ChatMessage.create({
        content: publicContent,
        authorId: user.id,
        authorUsername: userDoc ? publicName(userDoc) : user.username,
        profileAnimal: userDoc?.profileAnimal || null,
        isAnonymous: Boolean(isAnonymous),
        parentId: parentId || null,
        upvotes: [],
        downvotes: []
    });

    // One eligible Arena reply per UTC day. Extra posts cannot farm the reply cap.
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
    const msgType = parentId ? 'chat_reply' : 'chat_message';
    await recordSiteEvent(msgType, {
        user: userDoc?.displayName || user.username,
        content: publicContent
    }, req);

    return res.status(201).json({
        success: true,
        reward,
        data: { ...serializeCommunityItem(message, { viewerId: user.id, profileUrl: publicProfileUrl(userDoc) }), replies: [] }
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
        { _id: messageId, isDeleted: { $ne: true } },
        buildAtomicVotePipeline({ userId: new mongoose.Types.ObjectId(userId), vote: voteType }),
        { returnDocument: 'after', updatePipeline: true }
    );
    if (!message) return res.status(404).json({ success: false, error: 'Message not found' });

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
    const isAdminOrMod = authorization.user.role === 'admin' || authorization.user.role === 'moderator';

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

    return res.status(200).json({
        success: true,
        message: 'Message deleted'
    });
}
