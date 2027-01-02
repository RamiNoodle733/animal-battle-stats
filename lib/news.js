'use strict';

const mongoose = require('mongoose');
const Notice = require('./models/Notice');
const User = require('./models/User');
const { PERSON_FIELDS, publicPerson } = require('./community-serializer');
const { weekOf } = require('../astro/src/lib/week.mjs');
const { DARE, GIFT } = require('./allowance.mjs');

const same = (a, b) => String(a) === String(b);
const { dayIndex: dayOf, dayNumber, dayStart, utcDay } = require('./game-day.mjs');
const { HELD, TAKE } = require('../astro/src/lib/held.mjs');
const enabled = HELD ? {} : { kind: { $ne: 'held' } };
// Lines for everybody, in data/news-lines.json: { "at": "2026-12-28T00:00:00Z", "words": "…", "href": "/…" }.
// Each one shows to the accounts that were there when it went out. Nothing is stored per account but the last look.
const { DUEL } = require('../astro/src/lib/five.mjs');
const LINES = require('../data/news-lines.json').flatMap(line => {
    const at = line.at === 'extreme_diff' ? DUEL?.newsAt : line.at;
    return at ? [{ ...line, at: new Date(at) }] : [];
});
const { OPEN, NAME } = require('../astro/src/lib/heard.mjs');
if (OPEN) LINES.push({
    // Date of the rename announcement (Central time). Keep it stable across rebuilds and calendar changes.
    at: new Date('2026-12-31T10:20:00-06:00'),
    href: '/rare-spawn',
    words: 'Rare Spawn is now ' + NAME + '. Every answer drives you down one long road, from the farm to the middle of nowhere. The questions are getting easier too.'
});
const linesFor = (user, now) => LINES.filter(line => line.at <= now && line.at >= (user.createdAt || 0));
const isNew = (user, line) => !user.newsAt || line.at > user.newsAt;
const link = (chat, post) => '/community?' + (chat ? 'talk' : 'thread') + '=' + post._id + '&reply=' + post._id;

function recipients(post, parent, root) {
    const targets = new Map();
    for (const item of [parent, root]) {
        if (!item.authorId || same(item.authorId, post.authorId) || targets.has(String(item.authorId))) continue;
        targets.set(String(item.authorId), {
            to: item.authorId, from: post.isAnonymous ? null : post.authorId, inThread: item !== parent
        });
    }
    return [...targets.values()];
}

// Only the crossed XP interval, in one indexed command including the writes.
// Rank is read on opening the bell, when it can be different from the rank at payment.
async function passed({ from, previous, week }, now) {
    const low = Math.max(100, previous);
    if (!week || week.xp <= low || week.n < 1) return;
    await User.aggregate([
        { $match: { 'week.n': week.n, 'week.xp': { $gte: low, $lt: week.xp }, _id: { $ne: from } } },
        { $project: {
            _id: { $concat: ['passed:' + dayOf(now) + ':', { $toString: '$_id' }] },
            to: '$_id', from: { $literal: from }, kind: 'passed', week: { $literal: week.n },
            count: { $literal: 1 }, href: '/community#week', createdAt: now, seenAt: { $literal: null }
        } },
        { $merge: { into: Notice.collection.name, on: '_id', whenMatched: 'keepExisting', whenNotMatched: 'insert' } }
    ]).option({ maxTimeMS: 1500 });
}

async function agreement({ post, from, chat }, now) {
    if (!post.authorId || same(from, post.authorId)) return;
    if (post.parentId) {
        const Model = chat ? require('./models/ChatMessage') : require('./models/Comment');
        if (!(await require('./threads').ancestry(Model, post.parentId)).length) return;
    }
    const votes = post.upvotes.filter(id => !same(id, post.authorId));
    const _id = 'agree:' + post._id;
    // Keep the daily timestamp even when the last voter takes their vote back.
    if (!votes.length) return Notice.updateOne({ _id }, { $set: { count: 0, seenAt: now, from: null } });
    const added = votes.some(id => same(id, from));
    const move = { $and: [added, { $gt: [votes.length, { $ifNull: ['$count', 0] }] },
        { $lt: [{ $ifNull: ['$createdAt', new Date(0)] }, new Date(dayStart(dayNumber(now)))] }] };
    await Notice.updateOne({ _id }, [{ $set: {
        to: post.authorId, post: post._id, kind: 'agree', count: votes.length, href: link(chat, post),
        from: new mongoose.Types.ObjectId(added ? from : votes.at(-1)),
        createdAt: { $cond: [move, now, '$createdAt'] },
        seenAt: { $cond: [move, null, '$seenAt'] }
    } }], { upsert: added, updatePipeline: true });
}

// The single delivery boundary. A notification failure cannot undo the action that earned it.
async function tell(kind, event) {
    try {
        const { post, parent, root, chat, to, from } = event;
        const now = new Date(event.now ?? Date.now());
        if (kind === 'held') {
            if (!HELD || !to || !from || same(to, from)) return;
            // Further losses change the words and destination but never light the bell again.
            await Notice.updateOne({ _id: 'held:' + utcDay(now) + ':' + to }, {
                $setOnInsert: { kind, to, from, slug: event.slug, hp: event.hp, createdAt: now, seenAt: null, count: 1 },
                // Losing the same animal twice is still only one animal.
                $addToSet: { animals: { $each: event.animals || [event.slug] } }
            }, { upsert: true });
            return;
        }
        if (kind === 'dare' && DARE) {
            await Notice.updateOne({ _id: dareId(to, event.day, event.friends) }, {
                $setOnInsert: { to, kind, gameDay: event.day, score: event.score, count: GIFT,
                    href: '/extreme-diff#more', createdAt: now, seenAt: null }
            }, { upsert: true });
            return;
        }
        if (kind === 'winner') {
            await Notice.updateOne({ _id: 'winner:' + event.week }, {
                $setOnInsert: { to, kind, week: event.week, count: event.xp, href: '/community#players', createdAt: now, seenAt: null }
            }, { upsert: true });
            return;
        }
        if (kind === 'round') {
            await Notice.updateOne({ _id: ['round', event.code, dayOf(now)].join(':') }, {
                $setOnInsert: { to, kind, href: '/round/' + event.code, count: 1, createdAt: now, seenAt: null }
            }, { upsert: true });
            return;
        }
        if (kind === 'passed') return await passed(event, now);
        if (kind === 'agree') return await agreement(event, now);
        const targets = kind === 'reply' ? recipients(post, parent, root) : [{ to, from }];
        for (const target of targets) {
            if (!target.to || same(target.to, target.from)) continue;
            const key = kind === 'guess' ? event.day : kind === 'report' ? event.reportId : post._id;
            const href = kind === 'guess' ? '/extreme-diff' : kind === 'report' ? '/admin#reported' : link(chat, post);
            await Notice.updateOne({ _id: [kind, key, target.to].join(':') }, { $setOnInsert: {
                ...target, kind, post: post?._id, href, count: 1, createdAt: now, seenAt: null
            } }, { upsert: true });
        }
    } catch {
        console.warn('Notice unavailable:', kind);
    }
}

const dareId = (to, day, friends) => ['dare', to, day, friends].join(':');
async function seenDare(to, day, friends) {
    await Notice.updateOne({ _id: dareId(to, day, friends), to, seenAt: null }, { $set: { seenAt: new Date() } });
}

async function unseen(user) {
    const lines = linesFor(user, new Date(Date.now())).filter(line => isNew(user, line)).length;
    try { return lines + await Notice.countDocuments({ to: user._id, seenAt: null, ...enabled }); }
    catch { return 0; }
}

async function placeNow(user) {
    const { n, xp, at } = user.week;
    return 1 + await User.countDocuments({ 'week.n': n, $or: [
        { 'week.xp': { $gt: xp } },
        { 'week.xp': xp, 'week.at': { $lt: at } },
        { 'week.xp': xp, 'week.at': at, _id: { $lt: user._id } }
    ] });
}

// What was said, as far as anybody can read it in the thread itself.
async function wordsOf(rows) {
    const said = new Map();
    for (const [chat, model] of [[true, './models/ChatMessage'], [false, './models/Comment']]) {
        const ids = rows.filter(row => row.post && ['reply', 'agree'].includes(row.kind) && row.href.includes('?talk=') === chat).map(row => row.post);
        if (!ids.length) continue;
        const posts = await require(model).find({ _id: { $in: ids }, isHidden: { $ne: true }, isDeleted: { $ne: true } }).select('content').lean();
        for (const { _id, content } of posts) {
            const letters = [...content.replace(/\s+/g, ' ').trim()];
            said.set(String(_id), letters.length > 100 ? letters.slice(0, 99).join('').trim() + '…' : letters.join(''));
        }
    }
    return said;
}

function heldLine(row) {
    const card = require('./collection').cardFor(row.slug);
    const animal = card?.name || require('../data/more-holdable.json')[row.slug] || 'animal';
    const count = row.animals?.length || row.count;
    const rest = count - 1;
    return {
        count,
        words: 'took your ' + animal + (rest ? ', and ' + rest + (rest === 1 ? ' more is gone' : ' more are gone') : ' with ' + row.hp + ' HP left'),
        href: rest ? '/community#held' : TAKE ? '/extreme-diff#take-' + row.slug : card ? '/stats/' + row.slug : '/extreme-diff'
    };
}

async function openNews(user) {
    const to = user._id;
    const medal = await require('./week-winner').medals();
    const now = new Date(Date.now());
    const scope = { to, count: { $ne: 0 }, createdAt: { $lte: now }, ...enabled };
    const rows = await Notice.find(scope).sort({ createdAt: -1, _id: -1 }).limit(50).lean();
    const ids = [...new Set(rows.filter(row => row.from).map(row => String(row.from)))];
    const held = HELD && rows.some(row => row.kind === 'held') && require('./held');
    const people = ids.length ? await User.find({ _id: { $in: ids } }).select(held ? PERSON_FIELDS + ' ' + held.flags : PERSON_FIELDS).lean() : [];
    const shown = held && new Set(people.filter(p => held.eligible(p, now)).map(p => String(p._id)));
    const senders = new Map(people.map(person => [String(person._id), { ...publicPerson(person), ...medal(person) }]));
    const said = await wordsOf(rows);
    const week = weekOf(now.getTime());
    const place = user.week?.n === week && rows.some(row => row.week === week) ? await placeNow(user) : null;
    const rounds = rows.filter(row => row.kind === 'round');
    const words = rounds.length ? await require('./own-round').newsWords(rounds) : new Map();
    const data = rows.filter(row => row.kind !== 'round' || words.has(row._id)).map(row => ({
        ...(row.kind === 'dare' && { score: row.score, gameDay: row.gameDay,
            words: 'Your friend got ' + row.score + '. You have ' + row.count + ' more rounds.' }),
        ...(row.kind === 'winner' && { words: 'You won the week with ' + row.count.toLocaleString('en-US') + ' XP.' +
            (row.week === week - 1 ? ' Pick the animal everybody fights.' : '') }),
        ...(row.kind === 'round' && { words: words.get(row._id) }),
        kind: row.kind, count: row.count, href: row.href, createdAt: row.createdAt, unseen: !row.seenAt,
        ...(row.kind === 'held' && heldLine(row)),
        inThread: Boolean(row.inThread), place: row.week === week ? place : null,
        person: (row.kind !== 'held' || shown.has(String(row.from))) && senders.get(String(row.from)) || publicPerson(null),
        said: said.get(String(row.post)) || null
    }));
    const lines = linesFor(user, now).map(line => ({
        kind: 'line', words: line.words, href: line.href, createdAt: line.at, unseen: isNew(user, line)
    }));
    await Notice.updateMany({ ...scope, seenAt: null }, { $set: { seenAt: now } });
    if (lines.some(line => line.unseen)) await User.updateOne({ _id: to }, { $set: { newsAt: now } }, { timestamps: false });
    return [...data, ...lines].sort((a, b) => b.createdAt - a.createdAt);
}

async function forgetPosts(ids) {
    await Notice.deleteMany({ post: { $in: ids } });
}

async function forgetAccount(id) {
    await Notice.deleteMany({ to: id });
    await Notice.updateMany({ from: id }, { $unset: { from: 1 } });
}

module.exports = { LINES, tell, recipients, unseen, openNews, forgetPosts, forgetAccount, seenDare };
