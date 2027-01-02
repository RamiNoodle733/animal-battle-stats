'use strict';

const mongoose = require('mongoose');
const Comment = require('./models/Comment');
const User = require('./models/User');
const { DAY, dayNumber, dateAt, latestDay, dateKey, offsetOf, startAt } = require('./game-day.mjs');
const { TITLE } = require('../astro/src/lib/heard.mjs');
const { authorizeRequest, getAuthUser } = require('./auth');
const { isMuted } = require('./admin');
const { nameOf } = require('./rare-board');
const { publicName } = require('./moderation');
const { reportSession, guestMark } = require('./community-serializer');
const fs = require('node:fs');
const path = require('node:path');
const { consumeRateLimit, requestIdentity } = require('./distributed-rate-limit');

const games = new Map([['ja-rare', TITLE]]);
const saved = new Map();
const fail = (res, status, code = 'invalid') => res.status(status).json({ success: false, code });

function gameOf(topic) {
    const match = typeof topic === 'string' && /^([a-z]+-[a-z-]+)-(0|[1-9]\d{0,6})$/.exec(topic);
    if (match && games.has(match[1])) return { title: games.get(match[1]), day: Number(match[2]) };
}

function allowed(topic, writing, now = Date.now(), offset) {
    const game = gameOf(topic);
    if (!game) return false;
    if (writing) return game.day === dayNumber(now) && game.day >= dateAt(now, 720) && game.day <= latestDay(now);
    // On a guest GET the offset travels in the URL, keeping this a simple request.
    const today = offset === undefined ? dayNumber(now) : dateAt(now, offsetOf(offset));
    return game.day >= today - 6 && game.day <= today;
}

function invalidate(topic) {
    for (const [key, entry] of saved) if (!topic || entry.topic === topic) saved.delete(key);
}

// Keep the hot page warm during a burst of posts and hearts. If a read is already in flight
// discard that snapshot. Deletions and moderation evict the affected pages to refill any holes.
function update(post, author) {
    const added = author && shared(post, author);
    for (const [key, entry] of saved) {
        if (entry.topic !== post.topic) continue;
        if (!entry.rows) { saved.delete(key); continue; }
        if (added) {
            if (entry.before || entry.rows.some(row => row.id === added.id)) continue;
            entry.rows.push(added);
            entry.rows.sort((a, b) => b.time - a.time || b.id.localeCompare(a.id));
            entry.rows.splice(31);
        } else {
            const row = entry.rows.find(one => one.id === String(post._id));
            if (row) row.voters = post.upvotes.map(String);
        }
    }
    return added;
}

// Cache the promise too: even the first simultaneous readers share one aggregate, including current public names.
function rows(topic, before, filter, limit) {
    const key = topic + ':' + before;
    const now = Date.now();
    for (const [k, entry] of saved) if (entry.until <= now) saved.delete(k);
    if (saved.has(key)) return saved.get(key).result;
    const result = Comment.aggregate([
        { $match: filter },
        { $sort: { createdAt: -1, _id: -1 } },
        { $limit: limit + 1 },
        { $project: { topic: 1, authorId: 1, content: 1, createdAt: 1, upvotes: 1, reports: 1 } },
        { $lookup: {
            from: User.collection.name, localField: 'authorId', foreignField: '_id', as: 'people',
            pipeline: [{ $project: { username: 1, displayName: 1, profileAnimal: 1, requiresUsernameChange: 1, role: 1, createdAt: 1 } }]
        } }
    ]).exec().then(posts => posts.map(post => shared(post, post.people[0])));
    if (topic) {
        if (saved.size >= 80) saved.delete(saved.keys().next().value);
        const entry = { topic, before, result, until: now + 20000 };
        saved.set(key, entry);
        result.then(list => { entry.rows = list; }, () => { if (saved.get(key) === entry) saved.delete(key); });
    }
    return result;
}

// Only the stem of a real 128 px thumbnail. No roster download in a reader's browser.
let pictures;
function portrait(animal) {
    if (!animal) return null;
    if (!pictures) {
        pictures = new Map();
        try {
            const folder = process.env.ABS_STATIC_DIR || path.join(__dirname, '..', 'dist');
            for (const { n, s, i } of JSON.parse(fs.readFileSync(path.join(folder, 'data/animals-lite.json'), 'utf8'))) {
                const stem = i?.match(/^\/images\/animals\/v\/([a-z0-9-]+)-128\.webp$/)?.[1];
                if (stem) pictures.set(n.toLowerCase(), stem).set(s, stem);
            }
        } catch { /* A source checkout without built photos. */ }
    }
    return pictures.get(animal.toLowerCase()) || null;
}

function shared(post, author) {
    const picture = portrait(author?.profileAnimal);
    return {
        id: String(post._id), name: nameOf(author), picture, text: post.content, time: +post.createdAt,
        author: String(post.authorId), topic: post.topic, voters: post.upvotes.map(String), reports: post.reports
    };
}

function show(row, viewer, session, feed = false) {
    const { id, name, picture, text, time, author, voters, reports } = row;
    const game = feed && gameOf(row.topic);
    return {
        id, name, picture, text, time, hearts: voters.length, mine: author === viewer, hearted: voters.includes(viewer),
        reported: Boolean(reports?.pending && (
            (viewer && reports.accounts?.slice(reports.reviewed || 0).some(who => String(who) === viewer)) ||
            ((viewer || session) && reports.guestMarks?.length && reports.guestMarks.includes(guestMark(viewer || session, id)))
        )),
        ...(game && { game: game.title, date: dateKey(game.day) })
    };
}

// The one comment for the first screen: of the newest thirty the one most people liked, then the newest. One somebody reported waits
// for the owner's look first.
function front(list) {
    const [best] = list.filter(row => !row.reports?.pending).sort((a, b) => b.voters.length - a.voters.length || b.time - a.time);
    return best && { id: best.id, picture: best.picture, text: best.text };
}

async function read(req, res) {
    const { topic, before = '', from } = req.query;
    const feed = from === 'ja';
    const limit = String(req.query.limit ?? (feed ? 30 : 8));
    const now = Date.now();
    if (!['8', '30'].includes(limit) || Array.isArray(req.query.limit) || typeof before !== 'string' ||
        (feed ? topic !== undefined : !allowed(topic, false, now, req.query.clock))) return fail(res, 400);
    const filter = { targetType: 'game', isHidden: false, topic: feed ? {
        $in: [...games.keys()].filter(key => key.startsWith('ja-')).flatMap(key =>
            Array.from({ length: 7 }, (_, n) => key + '-' + (latestDay(now) - n)))
    } : topic };
    const count = feed && !before ? { ...filter, createdAt: { $gte: new Date(now - DAY) } } : null;
    if (before) {
        const match = /^(\d{13})-([a-f0-9]{24})$/.exec(before);
        if (!match) return fail(res, 400);
        const createdAt = new Date(+match[1]);
        filter.$or = [{ createdAt: { $lt: createdAt } }, { createdAt, _id: { $lt: new mongoose.Types.ObjectId(match[2]) } }];
    }
    const all = await rows(topic, before, filter, 30);
    const viewer = getAuthUser(req)?.id, session = reportSession(req);
    const data = all.slice(0, +limit).map(row => show(row, viewer, session, feed));
    const tail = data.at(-1), line = !feed && !before && front(all);
    return res.status(200).json({
        success: true, data, before: all.length > +limit ? tail.time + '-' + tail.id : null, ...(line && { line }),
        ...(count && { count: await Comment.countDocuments(count) })
    });
}

async function post(req, res) {
    const { topic, content, parentId, isAnonymous } = req.body;
    const now = Date.now();
    if (!allowed(topic, true, now) || parentId || isAnonymous) return fail(res, 400);
    const { user } = await authorizeRequest(req);
    if (!user) return fail(res, 401, 'account');
    if (isMuted(user)) return fail(res, 403, 'slow');
    const identity = requestIdentity(req, user._id);
    if (!(await consumeRateLimit({ scope: 'comment-post', identity, max: 8, windowMs: 600000 })).allowed) return fail(res, 429, 'slow');
    const checked = require('./talk-ja').check(content);
    if (checked.code) return fail(res, 400, checked.code);

    // Fix the window to the question date so changing zone, simultaneous sends and deleting a post cannot grant a fourth slot.
    const day = new Date(startAt(gameOf(topic).day, 0));
    if (!(await consumeRateLimit({ scope: 'comment:' + topic, identity, max: 3, windowMs: DAY, now: day })).allowed) return fail(res, 429, 'many');
    const comment = await Comment.create({
        targetType: 'game', topic, content: checked.text, authorId: user._id, authorUsername: publicName(user)
    });
    const added = update(comment, user);
    req.countGamePost?.();
    await require('./site-events').recordSiteEvent('comment', { user: publicName(user), target: topic, content: checked.text }, req);
    return res.status(201).json({ success: true, data: show(added, String(user._id)) });
}

module.exports = { allowed, read, post, invalidate, update };
