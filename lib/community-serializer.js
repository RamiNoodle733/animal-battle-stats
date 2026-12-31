'use strict';

const { LEVEL_FIELDS, levelBadge } = require('./xpSystem');

const { createHash } = require('node:crypto');
const { publicName } = require('./moderation');
const { isMachineName } = require('./names');
const { publicLooks, publicProfileUrl } = require('./player-profile');

const PERSON_FIELDS = `username displayName profileAnimal role requiresUsernameChange economy.owned economy.title economy.frame economy.place economy.extreme.sets ${LEVEL_FIELDS} vip nameColor`;

function publicPerson(user) {
    if (!user) return { authorUsername: 'Somebody', profileAnimal: null, profileUrl: null };
    return {
        authorUsername: publicName(user), profileUrl: publicProfileUrl(user),
        profileAnimal: user.profileAnimal || null, ...publicLooks(user), ...levelBadge(user),
        nameColor: user.nameColor || null
    };
}

async function namesFor(handles) {
    const names = [...new Set(handles.filter(isMachineName))];
    if (!names.length) return new Map();
    const match = { $in: names.map(name => new RegExp('^' + name + '$', 'i')) };
    const users = await require('./models/User').find({ $or: [{ username: match }, { startedAs: match }] })
        .select('username startedAs displayName profileAnimal requiresUsernameChange').lean();
    return new Map(users.map(user => [(user.startedAs || user.username).toLowerCase(), publicName(user)]));
}

async function staffRows(rows = [], field = 'username') {
    const names = await namesFor(rows.map(row => row[field]));
    return rows.map(row => {
        const shownAs = names.get(row[field]?.toLowerCase());
        return shownAs ? { ...row, shownAs } : row;
    });
}

// Replace old handles in saved sentences and orphaned author copies only on the way out.
async function publicPosts(items) {
    const rows = [];
    const visit = item => {
        rows.push(item);
        item.replies?.forEach(visit);
    };
    items.forEach(visit);
    const fields = ['content', 'parentContent', 'authorUsername', 'parentUsername'];
    const pattern = /\btrainer_(?:\d{4,6}|[a-f0-9]{10})\b/gi;
    const names = new Set();
    for (const row of rows) for (const field of fields) {
        for (const name of row[field]?.match(pattern) || []) names.add(name.toLowerCase());
    }
    if (!names.size) return items;
    const byName = await namesFor([...names]);
    for (const row of rows) for (const field of fields) {
        if (row[field]) row[field] = row[field].replace(pattern, username => byName.get(username.toLowerCase())
            || publicName({ username, profileAnimal: row.profileAnimal }));
    }
    return items;
}

function asObject(value) {
    return value?.toObject ? value.toObject() : (value || {});
}

function sameId(left, right) {
    return Boolean(left && right && String(left) === String(right));
}

// Guests have no account. Only a digest specific to this post is saved with a report.
function reportSession(req) {
    return /(?:^|;\s*)absReport=([a-f0-9-]{36})(?:;|$)/.exec(req.headers?.cookie || '')?.[1];
}

function guestMark(session, id) {
    return createHash('sha256').update(session + ':' + String(id).toLowerCase()).digest('hex');
}

function voteState(item, viewerId) {
    if (!viewerId) return null;
    if ((item.upvotes || []).some((id) => sameId(id, viewerId))) return 'up';
    if ((item.downvotes || []).some((id) => sameId(id, viewerId))) return 'down';
    if (item.userVote === 'up' || item.userVote === 'down') return item.userVote;
    return null;
}

/**
 * Serialize a comment or chat document for an untrusted client. Account IDs and
 * voter membership never cross this boundary; authorization-derived booleans do.
 */
function serializeCommunityItem(value, options = {}) {
    const item = options.person ? { ...asObject(value), ...options.person } : asObject(value);
    const viewerId = options.viewerId || null;
    const anonymous = Boolean(item.isAnonymous);
    const upvoteCount = Array.isArray(item.upvotes) ? item.upvotes.length : Number(item.upvoteCount) || 0;
    const downvoteCount = Array.isArray(item.downvotes) ? item.downvotes.length : Number(item.downvoteCount) || 0;
    const result = {
        _id: item._id,
        content: item.content,
        authorUsername: anonymous ? 'Somebody' : (options.authorUsername || publicName({ username: item.authorUsername, profileAnimal: item.profileAnimal })),
        profileAnimal: anonymous ? null : (options.profileAnimal ?? item.profileAnimal ?? null),
        isAnonymous: anonymous,
        profileUrl: anonymous ? null : (options.profileUrl || item.profileUrl || null),
        parentId: item.parentId || null,
        createdAt: item.createdAt,
        lastActivityAt: item.lastActivityAt || item.createdAt,
        title: anonymous ? null : item.title || null,
        ...(!anonymous && options.person?.level && { level: options.person.level }),
        ...(!anonymous && options.person?.prestige > 0 && { prestige: options.person.prestige }),
        place: anonymous ? null : options.person?.place || null,
        frame: anonymous ? null : item.frame || null,
        ...(!anonymous && options.person?.wonLastWeek && { wonLastWeek: true }),
        ...(!anonymous && options.person?.set && { set: options.person.set }),
        vip: !anonymous && item.vip === true,
        ...(!anonymous && options.person?.vip && { vipNumber: options.person.vipNumber }),
        nameColor: anonymous ? null : item.nameColor || null,
        updatedAt: item.updatedAt,
        upvoteCount,
        downvoteCount,
        score: upvoteCount - downvoteCount,
        userVote: voteState(item, viewerId),
        reportedByMe: Boolean(item.reports?.pending && (
            (viewerId && item.reports.accounts?.slice(item.reports.reviewed || 0).some(id => sameId(id, viewerId)))
            || ((viewerId || options.session) && item.reports.guestMarks?.includes(guestMark(viewerId || options.session, item._id))))),
        canDelete: Boolean(options.canModerate || item.canDelete || sameId(item.authorId, viewerId))
    };

    ['targetType', 'animalId', 'animalName', 'comparisonKey', 'animalImage', 'replyCount', 'parentContent', 'parentUsername']
        .forEach((field) => {
            if (item[field] !== undefined) result[field] = item[field];
        });

    if (Array.isArray(item.replies)) {
        const nestedOptions = { viewerId, session: options.session, canModerate: options.canModerate };
        result.replies = item.replies.map((reply) => serializeCommunityItem(reply, nestedOptions));
    }

    return result;
}

module.exports = { reportSession, guestMark, PERSON_FIELDS, publicPerson, publicPosts, staffRows, serializeCommunityItem, voteState };
