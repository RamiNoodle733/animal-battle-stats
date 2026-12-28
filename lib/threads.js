'use strict';

const User = require('./models/User');
const { PERSON_FIELDS, publicPerson, serializeCommunityItem, publicPosts } = require('./community-serializer');

const visible = { isHidden: { $ne: true } }; // ChatMessage also excludes deleted rows.
const stamp = row => new Date(row.lastActivityAt || row.createdAt).getTime();
const newest = (a, b) => stamp(b) - stamp(a) || String(b._id).localeCompare(String(a._id));

// Merge the indexed page with legacy roots *before* slicing. No request runs the migration.
async function roots(Model, filter, { limit, skip = 0, before }) {
    const base = { ...filter, ...visible, parentId: null };
    const page = (query, field) => Model.find({ ...base, ...query })
        .sort({ [field]: -1, _id: -1 }).limit(limit + skip).lean();
    const [active, legacy] = await Promise.all([
        page({ lastActivityAt: { $exists: true, ...(before && { $lt: before }) } }, 'lastActivityAt'),
        page({ lastActivityAt: { $exists: false }, ...(before && { createdAt: { $lt: before } }) }, 'createdAt')
    ]);
    return active.concat(legacy).sort(newest).slice(skip, skip + limit);
}

// A direct link or reply must not provide a way around a hidden ancestor.
async function ancestry(Model, id) {
    const path = [];
    const seen = new Set();
    while (id) {
        if (seen.has(String(id))) return [];
        seen.add(String(id));
        const post = await Model.findOne({ _id: id, ...visible }).lean();
        if (!post) return [];
        path.push(post);
        id = post.parentId;
    }
    return path;
}

async function descendants(Model, parents, fields, page) {
    const rows = [];
    const seen = new Set(parents.map(String));
    let depth = 0;
    while (parents.length) {
        if (page && (depth++ >= 20 || rows.length >= page.remaining)) {
            page.truncated = true;
            break;
        }
        const query = Model.find({ parentId: { $in: parents }, ...visible }, fields);
        if (page) query.sort({ createdAt: -1, _id: -1 }).limit(page.remaining - rows.length);
        const batch = await query.lean();
        parents = [];
        for (const row of batch) {
            if (seen.has(String(row._id))) continue;
            seen.add(String(row._id));
            rows.push(row);
            parents.push(row._id);
        }
    }
    return rows;
}

function activity(root, replies) {
    let last = root;
    for (const row of replies.slice().sort((a, b) => a.createdAt - b.createdAt || String(a._id).localeCompare(String(b._id)))) {
        if (String(last.authorId) !== String(row.authorId)) last = row;
    }
    return last.createdAt;
}

// A concurrent reply, removal or review can invalidate the snapshot while we walk the tree.
async function refresh(Model, id, missingOnly = false) {
    while (id) {
        const root = await Model.findOne({ _id: id, parentId: null }).lean();
        if (!root || (missingOnly && root.lastActivityAt)) return;
        const replies = await descendants(Model, [root._id], 'authorId createdAt');
        const result = await Model.updateOne({
            _id: id, activityVersion: root.activityVersion ?? null,
            ...(missingOnly && { lastActivityAt: { $exists: false } })
        }, {
            $set: { lastActivityAt: activity(root, replies) }, $inc: { activityVersion: 1 }
        }, { timestamps: false });
        if (result.matchedCount || missingOnly) return;
    }
}

async function changed(Model, post, removedIds = []) {
    if (removedIds.length) await require('./news').forgetPosts(removedIds);
    if (post.parentId) await refresh(Model, (await ancestry(Model, post.parentId)).at(-1)?._id);
}

async function replied(Model, path, post) {
    const root = path.at(-1);
    await refresh(Model, root._id);
    await require('./news').tell('reply', { post, root, parent: path[0], chat: Model.modelName === 'ChatMessage' });
}

async function discussion(Model, selected, viewerId, page = {}, session) {
    // Bound public reads, but always include the visible path to a linked answer.
    page.remaining = 1000 - selected.length;
    const children = await descendants(Model, selected.map(row => row._id), undefined, page);
    if (page.truncated && page.path) {
        const loaded = new Set(children.map(row => String(row._id)));
        for (const row of page.path.slice(0, -1).reverse()) {
            if (!loaded.has(String(row._id))) children.push(row);
        }
    }
    const bottomUp = children.slice().reverse();
    children.sort((a, b) => a.createdAt - b.createdAt || String(a._id).localeCompare(String(b._id)));
    const rows = selected.concat(children);
    const ids = new Set(rows.filter(row => !row.isAnonymous && row.authorId).map(row => String(row.authorId)));
    if (viewerId) ids.add(viewerId);
    const users = ids.size ? await User.find({ _id: { $in: [...ids] } }).select(PERSON_FIELDS + ' createdAt').lean() : [];
    const medal = await require('./week-winner').medals();
    const people = new Map(users.map(user => [String(user._id), { ...publicPerson(user), ...medal(user) }]));
    const canModerate = users.some(u => String(u._id) === viewerId && require('./admin').isStaff(u));
    const nodes = new Map(rows.map(row => {
        const person = people.get(String(row.authorId)) || publicPerson(null);
        const data = serializeCommunityItem(row, { person, session, viewerId, canModerate, authorUsername: person.authorUsername });
        return [String(row._id), { ...data, replies: [], replyCount: 0 }];
    }));
    for (const child of children) {
        const parent = nodes.get(String(child.parentId));
        const node = nodes.get(String(child._id));
        node.parentUsername = parent.authorUsername;
        node.parentContent = parent.content;
        parent.replies.push(node);
    }
    for (const row of bottomUp) {
        const parent = nodes.get(String(row.parentId));
        const child = nodes.get(String(row._id));
        parent.replyCount += 1 + child.replyCount;
        const latest = child.latestReplyAt || child.createdAt;
        if (!parent.latestReplyAt || parent.latestReplyAt < latest) parent.latestReplyAt = latest;
    }
    return publicPosts(selected.map(row => nodes.get(String(row._id))));
}

module.exports = { roots, ancestry, descendants, activity, refresh, changed, replied, discussion };
