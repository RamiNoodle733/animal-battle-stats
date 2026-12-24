'use strict';

// "14th on the site today": everybody who finished today's Extreme Diff here, guests too, and where one of them stands.
// Picks are fought again here (lib/extreme.js), so no score from a browser is ever read. One person is one row: an
// account counts once on all its devices, and a guest who signs up turns into their account.

const crypto = require('node:crypto');
const ExtremeFinish = require('./models/ExtremeFinish');
const User = require('./models/User');
const { isStaff } = require('./admin');
const { consumeRateLimit } = require('./distributed-rate-limit');
const { checkGames, dayNumber } = require('./extreme');
const { reallyPlayed } = require('./extreme-pay.mjs');
const { isNameHidden, publicName } = require('./moderation');
const { playerNumbers } = require('./player-numbers');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');

const DAY = 86400000;
// A game that was open at midnight still counts for the day it was dealt.
const GRACE = 30 * 60000;
const KEPT = 8 * DAY;
const TOP = 10;
// A classroom or a family shares one connection.
const GUESTS_A_DAY = 40;
const TOKEN = /^[\w-]{16,64}$/;
// What the start screen shows is worked out once every few seconds, however many people open it at once.
const FRESH = 5000;

// Two games that a check of our own finished on the live page on December 23, 2026. Nobody played them, so they don't
// count. This line can go once that day is over.
const NOBODYS = { userId: null, score: 99, at: { $gte: new Date('2026-12-24T02:13:30Z'), $lt: new Date('2026-12-24T02:17:10Z') } };

const USER_FIELDS = 'username displayName profileAnimal requiresUsernameChange role createdAt economy.extreme.days';

const counts = (day, now) => Number.isSafeInteger(day) && (day === dayNumber(now) || (day === dayNumber(now) - 1 && now - dayStart(day + 1) <= GRACE));
const guestRow = (day, token) => (typeof token === 'string' && TOKEN.test(token) ? `${day}:g:${crypto.createHash('sha256').update(`${day}:${token}`).digest('hex').slice(0, 32)}` : null);
const userRow = (day, userId) => `${day}:u:${userId}`;

// The first result somebody sends for a day is the one that stays. `settled`: it is the one on their account, which
// decides even when another device was faster.
async function keep(_id, { day, score, userId = null }, now, settled = false) {
    const first = { day, userId, at: new Date(now), expiresAt: new Date(dayStart(day + 1) + KEPT) };
    try {
        await ExtremeFinish.updateOne({ _id }, settled ? { $set: { score }, $setOnInsert: first } : { $setOnInsert: { ...first, score } }, { upsert: true });
    } catch (error) {
        if (error?.code !== 11000) throw error; // the same person, twice at once
        if (settled) await ExtremeFinish.updateOne({ _id }, { $set: { score } });
    }
    // Gone again already when they logged in at that very moment.
    return (await ExtremeFinish.findById(_id).lean()) || { score };
}

// The game these picks make, or null when they could never have been played or nobody really played.
async function fought(day, picks, now) {
    const [game] = await checkGames([{ day, picks }], now);
    return game && reallyPlayed(game.grades) ? game : null;
}

async function guestFinished({ day, picks, token, address }, now) {
    const row = guestRow(day, token);
    if (!row) return null;
    const known = await ExtremeFinish.findById(row).lean();
    if (known) return { row, score: known.score };
    const game = await fought(day, picks, now);
    if (!game) return null;
    const budget = await consumeRateLimit({ scope: 'extreme-guest', identity: `net:${address}`, max: GUESTS_A_DAY, windowMs: DAY, now: new Date(now) });
    if (!budget.allowed) return null;
    const { score } = await keep(row, game, now);
    return { row, score };
}

// A game that isn't on the account yet counts from its picks: saving it (lib/rewards.js) comes to the same score.
async function playerFinished(user, { day, picks, token }, now) {
    const saved = (user.economy?.extreme?.days || []).find(([date]) => date === day);
    const game = saved ? { day, score: saved[1] } : await fought(day, picks, now);
    if (!game) return null;
    const staff = isStaff(user);
    const row = userRow(day, user._id);
    const { score } = staff ? game : await keep(row, { ...game, userId: user._id }, now, Boolean(saved));
    // Whoever played it on this device before they logged in is the same person.
    const guest = guestRow(day, token);
    if (guest) await ExtremeFinish.deleteOne({ _id: guest });
    return { row, score, staff };
}

// Everybody who finished `day`, counted in one go: how many, the best score, the ten best, and where `me` stands.
// Ties share the better place. `next`: the number the next new player gets (lib/player-numbers.js), or null.
async function standing(day, me = null) {
    const than = (which) => ({ $sum: { $cond: [{ [which]: ['$score', me ? me.score : 0] }, 1, 0] } });
    const numbered = playerNumbers().catch(() => ({ next: null, of: () => null }));
    const [{ all: [all = { finished: 0, best: null, above: 0, below: 0 }], top: rows }] = await ExtremeFinish.aggregate([
        { $match: { day, $nor: [NOBODYS] } },
        { $facet: {
            all: [{ $group: { _id: null, finished: { $sum: 1 }, best: { $max: '$score' }, above: than('$gt'), below: than('$lt') } }],
            top: [{ $sort: { score: -1, at: 1 } }, { $limit: TOP }]
        } }
    ]);
    const ids = rows.map(({ userId }) => userId).filter(Boolean);
    const users = new Map((ids.length ? await User.find({ _id: { $in: ids } }).select(USER_FIELDS).lean() : []).map((user) => [String(user._id), user]));
    const numbers = await numbered;
    const top = rows.map(({ _id, score, userId }) => {
        const user = users.get(String(userId));
        const named = user && !isNameHidden(user);
        return {
            place: rows.findIndex((row) => row.score === score) + 1,
            score,
            name: user ? publicName(user) : null,
            username: named ? user.username : null,
            number: named ? numbers.of(userId) : null,
            animal: user?.profileAnimal || null,
            you: _id === me?.row
        };
    });
    return { day, finished: all.finished, best: all.best, top, mine: me && { place: all.above + 1, score: me.score, below: all.below, staff: Boolean(me.staff) }, next: numbers.next };
}

let shown = { day: -1, at: 0, data: null };
async function today(now = Date.now()) {
    const day = dayNumber(now);
    if (shown.day !== day || now - shown.at > FRESH) {
        const data = standing(day);
        shown = { day, at: now, data };
        data.catch(() => { if (shown.data === data) shown = { day: -1, at: 0, data: null }; });
    }
    return shown.data;
}

// Somebody finished `day`: counts them, once, and says where they stand. Null when that day is over.
async function finish({ userId = null, day, picks, token, address }, now = Date.now()) {
    if (!counts(day, now)) return null;
    const user = userId && await User.findById(userId).select(USER_FIELDS).lean();
    return standing(day, user ? await playerFinished(user, { day, picks, token }, now) : await guestFinished({ day, picks, token, address }, now));
}

module.exports = { FRESH, GRACE, GUESTS_A_DAY, KEPT, TOP, counts, finish, guestRow, isStaff, standing, today, userRow };
