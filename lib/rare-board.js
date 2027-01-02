'use strict';

const Finish = require('./models/RareFinish');
const User = require('./models/User');
const { isStaff, counts, KEPT, TOP } = require('./world');
const { dayStart } = require('./game-day.mjs');
const { isNameHidden, publicName } = require('./moderation');
const vip = require('./vip');

const { SMALL } = require('../astro/src/lib/rare-editions.mjs');
const tongues = Object.keys(SMALL);
const FRESH = 20000;
const shown = new Map();
const id = (day, tongue, userId) => `${day}:${tongue}:${userId}`;
const eligible = (day, tongue, now) => tongues.includes(tongue) && day >= 0 && counts(day, now);
const identity = user => user && !isStaff(user) && !isNameHidden(user)
    ? { name: publicName(user), ...vip.sign(user) } : { name: null };

// Both branches are ranges on the same compound index, including the first finisher at a given distance.
const ahead = ({ day, tongue, points, at }) => ({ day, tongue, $or: [{ points: { $gt: points } }, { points, at: { $lt: at } }] });

async function leaders(filter, player) {
    const [of, rows] = await Promise.all([
        Finish.countDocuments(filter),
        Finish.find(filter).sort({ points: -1, at: 1 }).limit(TOP).lean()
    ]);
    const ids = rows.map(row => row.userId).filter(id => String(id) !== String(player?._id));
    const users = ids.length ? await User.find({ _id: { $in: ids } })
        .select('username displayName profileAnimal requiresUsernameChange role createdAt vip').lean() : [];
    if (player) users.push(player);
    const names = new Map(users.map(user => [String(user._id), identity(user)]));
    return { of, rows: rows.map(row => ({ ...row, player: names.get(String(row.userId)) || { name: null } })) };
}

// Cache only shared information. Fold local inserts into the list immediately, without looking up their names again.
function list(me, added, user) {
    const { day, tongue } = me;
    const key = `${day}:${tongue}`;
    const now = Date.now();
    for (const [k, entry] of shown) if (now - entry.at >= FRESH) shown.delete(k);
    let entry = shown.get(key);
    if (!entry) {
        entry = { at: now, data: leaders({ day, tongue }, user) };
        shown.set(key, entry);
        entry.data.catch(() => { if (shown.get(key) === entry) shown.delete(key); });
    } else if (added) {
        entry.data = entry.data.then(({ of, rows }) => {
            if (rows.some(row => row._id === me._id)) return { of, rows };
            const next = [...rows, { ...me, player: identity(user) }].sort((a, b) => b.points - a.points || a.at - b.at);
            return { of: of + 1, rows: next.slice(0, TOP) };
        });
    }
    return entry.data;
}

async function standing(me, added = false, user) {
    const [above, { of, rows }] = await Promise.all([Finish.countDocuments(ahead(me)), list(me, added, user)]);
    const place = above + 1;
    return { day: me.day, place, of: Math.max(of, place), top: rows.map(({ _id, player, points }) => ({ ...player, points, mine: me._id === _id })) };
}

async function finish(user, { day, tongue, points }, now = Date.now()) {
    if (!eligible(day, tongue, now) || isStaff(user)) return null;
    const userId = user._id;
    const row = { day, tongue, points, userId, at: new Date(now), expiresAt: new Date(dayStart(day + 1) + KEPT) };
    const result = await Finish.findOneAndUpdate({ _id: id(day, tongue, userId) }, { $setOnInsert: row },
        { upsert: true, returnDocument: 'after', includeResultMetadata: true }).lean();
    return standing(result.value, Boolean(result.lastErrorObject.upserted), user);
}

async function read(userId, day, tongue, now = Date.now(), player) {
    if (!eligible(day, tongue, now)) return null;
    const me = await Finish.findById(id(day, tongue, userId)).lean();
    return me && standing(me, false, player);
}

// Run after the payment commits, also for daily-games when somebody signs up after playing as a guest.
async function attach(reward, user, games, now) {
    for (const game of games) {
        if (!tongues.includes(game.tongue) || !reward.days?.some(row => row.name === 'rare' && row.day === game.day)) continue;
        const board = await finish(user, game, now).catch(() => null);
        if (board) reward.board = board;
    }
    return reward;
}

async function remove(userId) {
    await Finish.deleteMany({ userId });
    shown.clear();
}

const nameOf = user => identity(user).name;
module.exports = { ahead, attach, eligible, finish, nameOf, read, remove };
