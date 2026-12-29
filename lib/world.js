'use strict';

const { LEVEL_FIELDS, levelBadge } = require('./xpSystem');

// "3rd on today's leaderboard": who finished today's Extreme Diff here, and where one of them stands. Everybody is counted,
// but only accounts are on the list, and a place is a place among them. A guest hears the place their score would get and
// sees it in the list they get; nobody else does.
// Picks are fought again here (lib/extreme.js), so no score from a browser is ever read. One person is one row: an
// account counts once on all its devices, and a guest who signs up turns into their account.

const crypto = require('node:crypto');
const ExtremeFinish = require('./models/ExtremeFinish');
const User = require('./models/User');
const { isStaff } = require('./admin');
const { consumeRateLimit } = require('./distributed-rate-limit');
const { checkGames, dayNumber } = require('./extreme');
const { reallyPlayed } = require('./extreme-pay.mjs');
const { isNameHidden, publicName, publicUsername } = require('./moderation');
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

const { placeOf } = require('./grounds');
const USER_FIELDS = `vip ${LEVEL_FIELDS} economy.place username displayName profileAnimal requiresUsernameChange role createdAt economy.extreme.days pastScores`;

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
    if (known) return { row, score: known.score, guest: true };
    const game = await fought(day, picks, now);
    if (!game) return null;
    const budget = await consumeRateLimit({ scope: 'extreme-guest', identity: `net:${address}`, max: GUESTS_A_DAY, windowMs: DAY, now: new Date(now) });
    if (!budget.allowed) return null;
    const { score } = await keep(row, game, now);
    return { row, score, guest: true };
}

// A game that isn't on the account yet counts from its picks: saving it (lib/rewards.js) comes to the same score.
async function playerFinished(user, { day, picks, token }, now) {
    const saved = (user.economy?.extreme?.days || []).find(([date]) => date === day);
    if (!saved && Object.hasOwn(user.pastScores || {}, day)) return null;
    const game = saved ? { day, score: saved[1] } : await fought(day, picks, now);
    if (!game) return null;
    const staff = isStaff(user);
    const row = userRow(day, user._id);
    const { score } = staff ? game : await keep(row, { ...game, userId: user._id }, now, Boolean(saved));
    // Whoever played it on this device before they logged in is the same person.
    const guest = guestRow(day, token);
    if (guest) await ExtremeFinish.deleteOne({ _id: guest });
    return { row, score, staff, sign: { ...require('./vip').sign(user), ...(await require('./week-winner').medals())(user) }, animal: user.profileAnimal || null, person: { ...levelBadge(user), place: placeOf(user) } };
}

// `day` in one go: how many finished, and of the accounts among them how many, the best score, the ten best and where `me`
// stands. Whoever asks is always in the list they get. Ties share the better place. `next`: the number the next new player
// gets (lib/player-numbers.js), or null.
async function standing(day, me = null) {
    const than = (which) => ({ $sum: { $cond: [{ [which]: ['$score', me ? me.score : 0] }, 1, 0] } });
    const numbered = playerNumbers().catch(() => ({ next: null, of: () => null }));
    const accounts = { $match: { userId: { $ne: null } } };
    const [{ all: [{ finished } = { finished: 0 }], listed: [listed = { players: 0, best: null, above: 0, below: 0 }], top: rows }] = await ExtremeFinish.aggregate([
        { $match: { day } },
        { $facet: {
            all: [{ $count: 'finished' }],
            listed: [accounts, { $group: { _id: null, players: { $sum: 1 }, best: { $max: '$score' }, above: than('$gt'), below: than('$lt') } }],
            top: [accounts, { $sort: { score: -1, at: 1 } }, { $limit: TOP }]
        } }
    ]);
    const users = new Map((rows.length ? await User.find({ _id: { $in: rows.map(({ userId }) => userId) } }).select(USER_FIELDS).lean() : []).map((user) => [String(user._id), user]));
    const numbers = await numbered;
    const medal = await require('./week-winner').medals();
    const top = rows.map(({ _id, score, userId }) => {
        const user = users.get(String(userId));
        const named = user && !isNameHidden(user);
        return {
            ...medal(user),
            ...(named && require('./vip').sign(user)),
            place: rows.findIndex((row) => row.score === score) + 1,
            score,
            name: user ? publicName(user) : null,
            username: named ? publicUsername(user) : null,
            number: named ? numbers.of(userId) : null,
            animal: user?.profileAnimal || null,
            person: { ...levelBadge(user), place: placeOf(user) },
            you: _id === me?.row
        };
    });
    const mine = me && { place: listed.above + 1, score: me.score, below: listed.below, staff: Boolean(me.staff), guest: Boolean(me.guest) };
    // A guest sees the list as it would be with them on it, an account past the tenth place comes under the ten. Staff stay off.
    if (mine && !mine.staff && !top.some(({ you }) => you)) {
        const lower = top.filter(({ score }) => score < mine.score);
        for (const row of lower) row.place += 1;
        top.splice(top.length - lower.length, 0, { ...me.sign, place: mine.place, score: mine.score, name: null, username: null, number: null, animal: me.animal || null, person: me.person || { place: null }, you: true });
    }
    return { day, finished, players: listed.players, best: listed.best, top, mine, next: numbers.next };
}

// Two or three dates are open at once around the world, and each keeps its own copy.
const shown = new Map();
async function today(now = Date.now()) {
    const day = dayNumber(now);
    let kept = shown.get(day);
    if (!kept || now - kept.at > FRESH) {
        kept = { at: now, data: standing(day) };
        shown.set(day, kept);
        for (const old of shown.keys()) if (old < day - 2) shown.delete(old);
        const mine = kept;
        mine.data.catch(() => { if (shown.get(day) === mine) shown.delete(day); });
    }
    return kept.data;
}

// Somebody finished `day`: counts them, once, and says where they stand. Null when that day is over.
async function finish({ userId = null, day, picks, token, address }, now = Date.now()) {
    if (!counts(day, now)) return null;
    const user = userId && await User.findById(userId).select(USER_FIELDS).lean();
    return standing(day, user ? await playerFinished(user, { day, picks, token }, now) : await guestFinished({ day, picks, token, address }, now));
}

module.exports = { FRESH, GRACE, GUESTS_A_DAY, KEPT, TOP, counts, finish, fought, guestRow, isStaff, standing, today, userRow };
