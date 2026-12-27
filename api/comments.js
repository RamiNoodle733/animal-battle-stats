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
const { isMuted } = require('../lib/admin');
const { setCorsHeaders } = require('../lib/cors');
const { enforceRateLimit, requestIdentity } = require('../lib/distributed-rate-limit');
const mongoose = require('mongoose');
const { buildAtomicVotePipeline } = require('../lib/atomic-vote');
const { publicPosts, serializeCommunityItem } = require('../lib/community-serializer');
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

// Helper: Build comment tree with replies
function buildCommentTree(comments) {
    const commentMap = {};
    const rootComments = [];
    
    // First pass: create map
    comments.forEach(c => {
        const comment = c.toObject ? c.toObject() : c;
        comment.replies = [];
        commentMap[comment._id.toString()] = comment;
    });
    
    // Second pass: build tree
    comments.forEach(c => {
        const comment = commentMap[c._id.toString()];
        if (comment.parentId) {
            const parent = commentMap[comment.parentId.toString()];
            if (parent) {
                parent.replies.push(comment);
            }
        } else {
            rootComments.push(comment);
        }
    });
    
    // Sort replies by oldest first (ascending createdAt)
    Object.values(commentMap).forEach(comment => {
        if (comment.replies.length > 0) {
            comment.replies.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        }
    });
    
    return rootComments;
}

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

        const query = { isHidden: false };
        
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

        if (thread) query._id = thread;
        else query.parentId = null;
        const comments = await Comment.find(query)
            .sort({ createdAt: -1 })
            .limit(limit)
            .lean();
        if (thread && !comments.length) return res.status(404).json({ success: false, error: 'This thread is no longer available.' });
        // Page roots, then fetch their replies. A busy discussion must not lose
        // its parent just because newer replies filled the root page limit.
        let frontier = comments.map((comment) => comment._id);
        const seen = new Set(frontier.map(String));
        let truncated = false;
        for (let depth = 0; frontier.length && depth < 20; depth += 1) {
            const children = await Comment.find({ parentId: { $in: frontier }, isHidden: false })
                .sort({ createdAt: 1 }).limit(1000 - comments.length).lean();
            frontier = [];
            for (const child of children) {
                if (seen.has(String(child._id))) continue;
                seen.add(String(child._id)); comments.push(child); frontier.push(child._id);
            }
            if (comments.length >= 1000 || (depth === 19 && frontier.length)) { truncated = true; break; }
        }
        // An explicit thread may start at a reply; display it as this view's root.
        if (thread && comments[0]) comments[0].parentId = null;
        
        // Try to get current user data, but don't fail if User model has issues
        const viewer = getAuthUser(req);
        const userMap = {};
        let canModerate = false;
        try {
            const User = require('../lib/models/User');
            const authorIds = [...new Set(comments.map(c => c.authorId?.toString()).filter(Boolean))];
            if (viewer?.id && !authorIds.includes(viewer.id)) authorIds.push(viewer.id);
            if (authorIds.length > 0) {
                const users = await User.find({ _id: { $in: authorIds } })
                    .select('_id displayName username profileAnimal role requiresUsernameChange')
                    .lean();
                
                users.forEach(u => {
                    userMap[u._id.toString()] = {
                        displayName: publicName(u),
                        profileUrl: publicProfileUrl(u),
                        profileAnimal: u.profileAnimal
                    };
                    if (viewer?.id === u._id.toString()) canModerate = ['admin', 'moderator'].includes(u.role);
                });
            }
        } catch (userError) {
            console.error('Error fetching user data for comments:', userError);
            // Continue without user data - will use stored comment data
        }

        // Update comments with current user data
        const updatedComments = comments.map(c => {
            const authorId = c.authorId?.toString();
            const currentUser = authorId ? userMap[authorId] : null;
            return serializeCommunityItem({
                ...c,
            }, {
                viewerId: viewer?.id,
                canModerate,
                authorUsername: currentUser?.displayName || c.authorUsername,
                profileUrl: currentUser?.profileUrl,
                profileAnimal: currentUser?.profileAnimal ?? c.profileAnimal
            });
        });
        
        const tree = buildCommentTree(updatedComments);
        // Count ALL comments (including replies) for the total
        const countQuery = { ...query }; delete countQuery.parentId;
        const totalCount = thread ? comments.length : await Comment.countDocuments(countQuery);

        return res.status(200).json({
            success: true,
            count: totalCount,
            truncated,
            data: await publicPosts(tree)
        });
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
    const userDoc = await User.findById(user.id).select('username displayName profileAnimal requiresUsernameChange mutedUntil');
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

    // If this is a reply, get parent info
    if (parentId) {
        const parent = await Comment.findOne({ _id: parentId, isHidden: false });
        if (!parent) {
            return res.status(404).json({ success: false, error: 'Parent comment not found' });
        }
        commentData.parentId = parentId;
        commentData.targetType = parent.targetType;
        commentData.animalId = parent.animalId;
        commentData.animalName = parent.animalName;
        commentData.comparisonKey = parent.comparisonKey;
        
        // Record the reply (with the actual username even for anonymous, for moderation)
        const displayName = isAnonymous ? `Anonymous (${user.username})` : user.username;
        const parentAuthor = parent.isAnonymous ? 'Anonymous' : publicName({ username: parent.authorUsername, profileAnimal: parent.profileAnimal });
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
        
        // Record the new comment (with the actual username even for anonymous, for moderation)
        const displayName = isAnonymous ? `Anonymous (${user.username})` : user.username;
        notificationType = 'comment';
        notificationData = {
            user: displayName,
            target: targetType === 'animal' ? animalName : comparisonKey,
            content: publicContent.substring(0, 100) + (publicContent.length > 100 ? '...' : '')
        };
        rewardAction = 'comment';
    }

    const comment = await Comment.create(commentData);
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

    await recordSiteEvent(notificationType, notificationData, req);

    return res.status(201).json({
        success: true,
        data: (await publicPosts([serializeCommunityItem(comment, { viewerId: user.id, profileUrl: publicProfileUrl(userDoc) })]))[0],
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
    const isModerator = ['admin', 'moderator'].includes(authorization.user.role);
    if (!isOwner && !isModerator) {
        return res.status(403).json({ success: false, error: 'Not authorized to delete this comment' });
    }

    // Record the deletion
    const displayName = comment.isAnonymous ? 'Anonymous' : user.username;
    await recordSiteEvent('comment_deleted', {
        user: displayName,
        target: comment.animalName || comment.comparisonKey || 'Unknown',
        content: comment.content
    }, req);

    // Remove the complete reply subtree so nested replies cannot become
    // unreachable orphan records when an ancestor is deleted.
    const descendants = await collectDescendantIds(targetId, (parentIds) => (
        Comment.find({ parentId: { $in: parentIds } }).select('_id').lean()
    ));
    await Comment.deleteMany({ _id: { $in: [targetId, ...descendants] } });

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
        { _id: id, isHidden: false },
        buildAtomicVotePipeline({ userId: objectUserId, vote: normalizedAction, toggle: true }),
        { returnDocument: 'after', updatePipeline: true }
    );
    if (!comment) return res.status(404).json({ success: false, error: 'Comment not found' });

    const score = comment.upvotes.length - comment.downvotes.length;
    const userVote = comment.upvotes.some(id => id.toString() === userId) ? 'up' : 
                     comment.downvotes.some(id => id.toString() === userId) ? 'down' : null;

    if (userVote === normalizedAction) {
        const authorName = comment.isAnonymous ? 'Anonymous' : publicName({ username: comment.authorUsername, profileAnimal: comment.profileAnimal });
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
