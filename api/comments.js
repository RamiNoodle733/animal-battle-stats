/**
 * API Route: /api/comments
 * Handles comments on animals and comparisons with replies and voting
 */

const { connectToDatabase } = require('../lib/mongodb');
const Comment = require('../lib/models/Comment');
const { findAnimal } = require('../lib/canonical-animals');
const { getAuthUser, authorizeRequest } = require('../lib/auth');
const { qualifiesForReplyGoal } = require('../lib/economy');
const { awardUserReward } = require('../lib/rewards');
const { recordSiteEvent } = require('../lib/site-events');
const { maskBlockedTerms, publicName } = require('../lib/moderation');
const { isMuted, isStaff } = require('../lib/admin');
const { setCorsHeaders } = require('../lib/cors');
const { enforceRateLimit, requestIdentity } = require('../lib/distributed-rate-limit');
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
        return res.status(400).json({ success: false, ...(req.body.topic !== undefined && { code: 'contact' }), error: postWarning });
    }

    try {
        await connectToDatabase();
        if (req.method === 'GET' && (req.query.topic !== undefined || req.query.from === 'ja')) {
            return await require('../lib/game-comments').read(req, res);
        }
        if (req.method === 'POST' && req.body?.topic !== undefined) {
            return await require('../lib/game-comments').post(req, res);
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
        console.error('Comment API Error:', error);
        return res.status(500).json({ success: false, error: 'Internal server error' });
    }
};

// GET: Get comments for an animal or comparison (with replies nested)
async function handleGet(req, res) {
    try {
        const { animalId, animalName, comparison, thread } = req.query;
        if (thread && !mongoose.isValidObjectId(thread)) return res.status(400).json({ success: false, error: 'Invalid thread ID' });
        const limit = boundedInteger(req.query.limit, 100, 1, 100);
        if (limit === null) return res.status(400).json({ success: false, error: 'Invalid limit' });
        if (animalId && !mongoose.isValidObjectId(animalId)) return res.status(400).json({ success: false, error: 'Invalid animal ID' });
        if (animalName !== undefined && (typeof animalName !== 'string' || !animalName.trim() || animalName.length > 100)) return res.status(400).json({ success: false, error: 'Invalid animal name' });
        if (comparison !== undefined && (typeof comparison !== 'string' || !comparison.trim() || comparison.length > 220)) return res.status(400).json({ success: false, error: 'Invalid comparison key' });

        const query = { isHidden: false, targetType: { $ne: 'game' } };
        
        if (animalId) {
            query.targetType = 'animal';
            query.animalId = animalId;
        } else if (animalName) {
            query.targetType = 'animal';
            // Escape special regex characters in animal name
            const escapedName = animalName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            query.animalName = { $regex: new RegExp(`^${escapedName}$`, 'i') };
        } else if (comparison) {
            query.targetType = 'comparison';
            query.comparisonKey = comparison;
        }

        const page = { path: thread && await threads.ancestry(Comment, thread) };
        const selected = thread ? page.path.slice(-1).filter(row => row.targetType !== 'game')
            : await threads.roots(Comment, query, { limit });
        if (thread && !selected.length) return res.status(404).json({ success: false, error: 'This thread is no longer available.' });
        const data = await threads.discussion(Comment, selected, getAuthUser(req)?.id, page, reportSession(req));
        const count = thread ? data[0].replyCount + 1 : await Comment.countDocuments(query);
        return res.status(200).json({ success: true, count, data, truncated: Boolean(page.truncated) });
    } catch (error) {
        console.error('handleGet error:', error);
        return res.status(500).json({ success: false, error: 'Failed to load comments' });
    }
}

// POST: Create a new comment or reply
async function handlePost(req, res) {
    const user = getAuthUser(req);
    if (!user) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    if (!await enforceRateLimit(res, {
        scope: 'comment-post',
        identity: requestIdentity(req, user.id),
        max: 8,
        windowMs: 10 * 60 * 1000
    })) return;

    const { targetType, animalId, animalName, comparisonKey, content, parentId, isAnonymous } = req.body || {};

    if (typeof content !== 'string' || content.trim().length === 0) {
        return res.status(400).json({ success: false, error: 'Comment content required' });
    }

    if (content.length > 1000) {
        return res.status(400).json({ success: false, error: 'Comment too long (max 1000 characters)' });
    }
    if (isAnonymous !== undefined && typeof isAnonymous !== 'boolean') return res.status(400).json({ success: false, error: 'isAnonymous must be true or false' });
    if (parentId && !mongoose.isValidObjectId(parentId)) return res.status(400).json({ success: false, error: 'Invalid parent comment ID' });

    const trimmedContent = content.trim();
    const publicContent = maskBlockedTerms(trimmedContent);

    // Get user's profile info for display
    const User = require('../lib/models/User');
    const userDoc = await User.findById(user.id).select(PERSON_FIELDS + ' mutedUntil');
    if (isMuted(userDoc)) {
        return res.status(403).json({ success: false, error: 'You can\'t post comments right now.' });
    }

    const commentData = {
        content: publicContent,
        authorId: user.id,
        authorUsername: publicName(userDoc || user),
        profileAnimal: userDoc?.profileAnimal || null,
        isAnonymous: !!isAnonymous,
        upvotes: [],
        downvotes: []
    };
    let notificationType;
    let notificationData;
    let rewardAction;
    let qualifyingReply = false;
    let path;

    // If this is a reply, get parent info
    if (parentId) {
        path = await threads.ancestry(Comment, parentId);
        const parent = path[0];
        if (!parent || parent.targetType === 'game') {
            return res.status(404).json({ success: false, error: 'Parent comment not found' });
        }
        commentData.parentId = parentId;
        commentData.targetType = parent.targetType;
        commentData.animalId = parent.animalId;
        commentData.animalName = parent.animalName;
        commentData.comparisonKey = parent.comparisonKey;
        
        // Record the reply
        const displayName = isAnonymous ? 'Somebody' : publicName(userDoc || user);
        const parentAuthor = parent.isAnonymous ? 'Somebody' : publicName({ username: parent.authorUsername, profileAnimal: parent.profileAnimal });
        notificationType = 'comment_reply';
        notificationData = {
            user: displayName,
            replyTo: parentAuthor,
            target: parent.animalName || parent.comparisonKey || 'Unknown',
            content: publicContent.substring(0, 100) + (publicContent.length > 100 ? '...' : '')
        };
        qualifyingReply = publicContent === trimmedContent && qualifiesForReplyGoal(parent, user.id, publicContent);
        rewardAction = 'reply';
    } else {
        // New top-level comment
        if (!targetType) {
            return res.status(400).json({ success: false, error: 'Target type required' });
        }
        commentData.targetType = targetType;
        
        if (targetType === 'animal') {
            if (!animalId && !animalName) {
                return res.status(400).json({ success: false, error: 'Animal ID or name required' });
            }
            if (animalId && !mongoose.isValidObjectId(animalId)) return res.status(400).json({ success: false, error: 'Invalid animal ID' });
            if (animalName !== undefined && (typeof animalName !== 'string' || !animalName.trim() || animalName.length > 100)) return res.status(400).json({ success: false, error: 'Invalid animal name' });
            const animal = findAnimal(animalId || animalName);
            if (!animal) return res.status(400).json({ success: false, error: 'Unknown animal' });
            commentData.animalId = animal._id;
            commentData.animalName = animal.name;
        } else if (targetType === 'comparison') {
            if (!comparisonKey) {
                return res.status(400).json({ success: false, error: 'Comparison key required' });
            }
            if (typeof comparisonKey !== 'string' || comparisonKey.length > 220) return res.status(400).json({ success: false, error: 'Invalid comparison key' });
            const pair = comparisonKey.split(/\s+vs\s+/i).map((name) => name.trim()).filter(Boolean);
            if (pair.length !== 2 || pair[0].toLowerCase() === pair[1].toLowerCase() || pair.some((name) => name.length > 100)) {
                return res.status(400).json({ success: false, error: 'Comparison key must identify two different animals' });
            }
            const animals = pair.map(findAnimal);
            if (animals.some((animal) => !animal) || animals[0]._id === animals[1]._id) return res.status(400).json({ success: false, error: 'Unknown comparison animal' });
            commentData.comparisonKey = animals.map((animal) => animal.name).sort().join(' vs ');
        } else {
            return res.status(400).json({ success: false, error: 'Invalid target type' });
        }
        
        // Record the new comment
        const displayName = isAnonymous ? 'Somebody' : publicName(userDoc || user);
        notificationType = 'comment';
        notificationData = {
            user: displayName,
            target: targetType === 'animal' ? animalName : comparisonKey,
            content: publicContent.substring(0, 100) + (publicContent.length > 100 ? '...' : '')
        };
        rewardAction = 'comment';
    }

    const comment = await Comment.create(commentData);
    if (path) await threads.replied(Comment, path, comment);
    let reward = null;
    try {
        reward = await awardUserReward({
            userId: user.id,
            action: rewardAction,
            qualifyingReply,
            sourceId: comment._id.toString()
        });
    } catch (rewardError) {
        console.error('Comment reward failed:', rewardError.message);
    }

    if (isAnonymous && reward) delete reward.claimKey;
    await recordSiteEvent(notificationType, notificationData, req);

    return res.status(201).json({
        success: true,
        data: (await publicPosts([serializeCommunityItem(comment, { viewerId: user.id, person: { ...publicPerson(userDoc), ...(await require('../lib/week-winner').medals())(userDoc) } })]))[0],
        reward
    });
}

// DELETE: Delete a comment (only by author)
async function handleDelete(req, res) {
    const authorization = await authorizeRequest(req);
    if (!authorization.ok) {
        return res.status(authorization.status).json({ success: false, error: authorization.error });
    }
    const user = authorization.auth;

    const { commentId, id } = req.query;
    const targetId = commentId || id;
    if (!targetId) {
        return res.status(400).json({ success: false, error: 'Comment ID required' });
    }
    if (!mongoose.isValidObjectId(targetId)) return res.status(400).json({ success: false, error: 'Invalid comment ID' });

    const comment = await Comment.findById(targetId);
    if (!comment) {
        return res.status(404).json({ success: false, error: 'Comment not found' });
    }

    const isOwner = comment.authorId?.toString() === user.id;
    const isModerator = isStaff(authorization.user);
    if (!isOwner && !isModerator) {
        return res.status(403).json({ success: false, error: 'Not authorized to delete this comment' });
    }

    // Record the deletion
    const displayName = comment.isAnonymous ? 'Somebody' : user.username;
    await recordSiteEvent('comment_deleted', {
        user: displayName,
        target: comment.topic || comment.animalName || comment.comparisonKey || 'Unknown',
        content: comment.content
    }, req);

    if (comment.targetType === 'game') {
        await Comment.deleteOne({ _id: targetId });
        require('../lib/game-comments').invalidate(comment.topic);
        return res.status(200).json({ success: true });
    }
    // Remove the complete reply subtree so nested replies cannot become
    // unreachable orphan records when an ancestor is deleted.
    const descendants = await collectDescendantIds(targetId, (parentIds) => (
        Comment.find({ parentId: { $in: parentIds } }).select('_id').lean()
    ));
    await Comment.deleteMany({ _id: { $in: [targetId, ...descendants] } });
    await threads.changed(Comment, comment, [targetId, ...descendants]);

    return res.status(200).json({
        success: true,
        message: 'Comment deleted'
    });
}

// PATCH: Upvote/downvote a comment
async function handlePatch(req, res) {
    const user = getAuthUser(req);
    if (!user) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    if (!await enforceRateLimit(res, {
        scope: 'comment-vote',
        identity: requestIdentity(req, user.id),
        max: 60,
        windowMs: 5 * 60 * 1000
    })) return;

    const { id } = req.query;
    const { action } = req.body || {};

    if (!id) {
        return res.status(400).json({ success: false, error: 'Comment ID required' });
    }
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ success: false, error: 'Invalid comment ID' });

    const userId = user.id;
    const normalizedAction = action === 'upvote' ? 'up' : action === 'downvote' ? 'down' : null;
    if (!normalizedAction) {
        return res.status(400).json({ success: false, error: 'Invalid action. Use upvote or downvote' });
    }
    const objectUserId = new mongoose.Types.ObjectId(userId);
    const comment = await Comment.findOneAndUpdate(
        { _id: id, isHidden: false, ...(normalizedAction === 'down' && { targetType: { $ne: 'game' } }) },
        buildAtomicVotePipeline({ userId: objectUserId, vote: normalizedAction, toggle: true }),
        { returnDocument: 'after', updatePipeline: true }
    );
    if (!comment) return res.status(404).json({ success: false, error: 'Comment not found' });

    if (comment.targetType === 'game') {
        require('../lib/game-comments').update(comment);
        return res.status(200).json({ success: true, hearts: comment.upvotes.length, hearted: comment.upvotes.some(v => String(v) === userId) });
    }
    await tell('agree', { post: comment, from: user.id, chat: false });
    const score = comment.upvotes.length - comment.downvotes.length;
    const userVote = comment.upvotes.some(id => id.toString() === userId) ? 'up' : 
                     comment.downvotes.some(id => id.toString() === userId) ? 'down' : null;

    if (userVote === normalizedAction) {
        const authorName = comment.isAnonymous ? 'Somebody' : publicName({ username: comment.authorUsername, profileAnimal: comment.profileAnimal });
        await recordSiteEvent(`comment_${action}`, {
            user: user.username,
            commentAuthor: authorName,
            target: comment.animalName || comment.comparisonKey || 'Unknown'
        }, req);
    }

    return res.status(200).json({
        success: true,
        score,
        userVote,
        upvotes: comment.upvotes.length,
        downvotes: comment.downvotes.length
    });
}
