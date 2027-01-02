'use strict';

const { LEVEL_FIELDS, levelBadge } = require('./xpSystem');

// "3rd on today's leaderboard": who finished today's Extreme Diff here, and where one of them stands. Everybody is counted,
// but only accounts are on the list, and a place is a place among them. A guest hears the place their score would get and
// sees it in the list they get; nobody else does.
// Picks are fought again here (lib/extreme.js), so no score from a browser is ever read. One person is one row: an
// account counts once on all its devices, and a guest who signs up turns into their account.

const crypto = require('node:crypto');
const ExtremeFinish = require('./models/ExtremeFinish');
const ExtremeCrowd = require('./models/ExtremeCrowd');
const User = require('./models/User');
const { isStaff } = require('./admin');
const { consumeRateLimit } = require('./distributed-rate-limit');
const { checkGames, dayNumber } = require('./extreme');
const { reallyPlayed } = require('./extreme-pay.mjs');
const { isNameHidden, publicName, publicUsername } = require('./moderation');
const { playerNumbers } = require('./player-numbers');
const { dayStart, ROUNDS } = require('../astro/src/lib/extreme-diff-day.mjs');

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
const USER_FIELDS = `vip ${LEVEL_FIELDS} economy.place username displayName profileAnimal requiresUsernameChange role createdAt economy.extreme.days economy.extreme.sets pastScores`;

const counts = (day, now) => Number.isSafeInteger(day) && (day === dayNumber(now) || (day === dayNumber(now) - 1 && now - dayStart(day + 1) <= GRACE));
const guestRow = (day, token) => (typeof token === 'string' && TOKEN.test(token) ? `${day}:g:${crypto.createHash('sha256').update(`${day}:${token}`).digest('hex').slice(0, 32)}` : null);
const userRow = (day, userId) => `${day}:u:${userId}`;

// The first result somebody sends for a day is the one that stays. `settled`: it is the one on their account, which
// decides even when another device was faster.
async function keep(_id, { day, score, userId = null }, now, settled = false) {
    const first = { day, userId, at: new Date(now), expiresAt: new Date(dayStart(day + 1) + KEPT) };
    let added = false;
    try {
        const result = await ExtremeFinish.updateOne({ _id }, settled ? { $set: { score }, $setOnInsert: first } : { $setOnInsert: { ...first, score } }, { upsert: true });
        added = result.upsertedCount === 1;
    } catch (error) {
        if (error?.code !== 11000) throw error; // the same person, twice at once
        if (settled) await ExtremeFinish.updateOne({ _id }, { $set: { score } });
    }
    const kept = await ExtremeFinish.findById(_id).lean();
    return { added, score: kept?.score ?? (added ? score : null) };
}

// Close the guest key atomically. A delete alone lets an in-flight guest request insert it
// again after sign-in. No day means no finish in the standings. Keep the old guest score
// only until submissions close so concurrent sign-ins can all tell if a guest came first.
async function closeGuest(_id, day) {
    const update = { $unset: { day: 1, at: 1 }, $set: { expiresAt: new Date(dayStart(day + 1) + GRACE) } };
    const close = upsert => ExtremeFinish.findOneAndUpdate({ _id }, update, { upsert, returnDocument: 'before', setDefaultsOnInsert: false }).lean();
    const before = await close(true).catch(error => {
        if (error?.code !== 11000) throw error;
        return close(false);
    });
    return before?.score;
}

async function countGame({ day, picks, grades }) {
    const $inc = { n: 1 };
    const $setOnInsert = {};
    picks.forEach((slug, i) => {
        $inc[`x.${i}`] = Number(grades[i] === 'extreme');
        if (slug) $inc[`p.${i}.${slug}`] = 1;
        else $setOnInsert[`p.${i}`] = {};
    });
    await ExtremeCrowd.updateOne({ _id: day }, { $inc, $setOnInsert }, { upsert: true });
}

// Read only the seven counters on the start screen. Even after play only ask for this game's picks.
async function comparison(day, picks) {
    const fields = { n: 1, x: 1 };
    picks?.forEach((slug, i) => { if (slug) fields[`p.${i}.${slug}`] = 1; });
    const row = await ExtremeCrowd.findById(day, fields).lean();
    if (!row || row.n < 10) return;
    const rare = Array.from({ length: ROUNDS }, (_, i) => {
        const x = row.x[i];
        if (x === 0 || x === row.n) return x ? 100 : 0;
        return Math.min(99, Math.max(1, Math.round(100 * x / row.n)));
    });
    return { n: row.n, rare, sent: picks?.map((slug, i) => (slug ? row.p?.[i]?.[slug] || 0 : null)) };
}

// A share is only true when nearly everybody who finished was counted, and "nobody else sent it" only when all were. A day
// that began before the count did, or a write that failed, falls short of one or both.
const known = (stats, finished) => Boolean(stats) && stats.n >= finished * 0.9;
function crowd(stats, finished, staff) {
    if (!known(stats, finished)) return null;
    // Staff see the same numbers but stand in none of them.
    const others = (n) => (staff ? n : n - 1);
    const all = stats.n >= finished && stats.sent.every((n) => n === null || others(n) >= 0);
    return { crowd: { rare: stats.rare, same: stats.sent.map((n) => (n === null || !all ? null : others(n))) } };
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
    if (known) return known.day === day ? { row, score: known.score, guest: true, game: await fought(day, picks, now).catch(() => null) } : null;
    const game = await fought(day, picks, now);
    if (!game) return null;
    const budget = await consumeRateLimit({ scope: 'extreme-guest', identity: `net:${address}`, max: GUESTS_A_DAY, windowMs: DAY, now: new Date(now) });
    if (!budget.allowed) return null;
    const { score, added } = await keep(row, game, now);
    if (score === null) return null;
    return { row, score, guest: true, game, added };
}

// A game that isn't on the account yet counts from its picks: saving it (lib/rewards.js) comes to the same score.
async function playerFinished(user, { day, picks, token }, now) {
    const saved = (user.economy?.extreme?.days || []).find(([date]) => date === day);
    if (!saved && Object.hasOwn(user.pastScores || {}, day)) return null;
    const game = saved ? await fought(day, picks, now).catch(() => null) : await fought(day, picks, now);
    const result = saved ? { day, score: saved[1] } : game;
    if (!result) return null;
    const staff = isStaff(user);
    const row = userRow(day, user._id);
    const { score, added } = staff ? result : await keep(row, { ...result, userId: user._id }, now, Boolean(saved));
    // Whoever played it on this device before they logged in is the same person.
    const guest = guestRow(day, token);
    if (guest && staff) await ExtremeFinish.deleteOne({ _id: guest });
    const guestScore = guest && !staff ? await closeGuest(guest, day) : undefined;
    return {
        row, score, staff, game: guestScore == null || guestScore === score ? game : null, added: added && guestScore == null,
        sign: { ...require('./player-profile').publicSigns(user), ...(await require('./week-winner').medals())(user) },
        animal: user.profileAnimal || null, person: { ...levelBadge(user), place: placeOf(user) }
    };
}

// `day` in one go: how many finished, and of the accounts among them how many, the best score, the ten best and where `me`
// stands. Whoever asks is always in the list they get. Ties share the better place. `next`: the number the next new player
// gets (lib/player-numbers.js), or null.
async function standing(day, me = null, player) {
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
    const ids = rows.map(row => row.userId).filter(id => !player || String(id) !== String(player._id));
    const users = new Map((ids.length ? await User.find({ _id: { $in: ids } }).select(USER_FIELDS).lean() : []).map((user) => [String(user._id), user]));
    if (player) users.set(String(player._id), player);
    const numbers = await numbered;
    const medal = await require('./week-winner').medals();
    const top = rows.map(({ _id, score, userId }) => {
        const user = users.get(String(userId));
        const named = user && !isNameHidden(user);
        return {
            ...medal(user),
            ...(named && require('./player-profile').publicSigns(user)),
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
        const data = Promise.all([standing(day), comparison(day).catch(() => null)])
            .then(([list, stats]) => ({ ...list, ...(known(stats, list.finished) && { rare: stats.rare }) }));
        kept = { at: now, data };
        shown.set(day, kept);
        for (const old of shown.keys()) if (old < day - 2) shown.delete(old);
        const mine = kept;
        mine.data.catch(() => { if (shown.get(day) === mine) shown.delete(day); });
    }
    return kept.data;
}

// Somebody finished `day`: counts them, once, and says where they stand. Null when that day is over.
async function finish({ userId = null, day, picks, token, address }, now = Date.now(), player) {
    if (!counts(day, now)) return null;
    const user = userId && (player !== undefined ? player : await User.findById(userId).select(USER_FIELDS).lean());
    const me = user ? await playerFinished(user, { day, picks, token }, now) : await guestFinished({ day, picks, token, address }, now);
    if (!me?.game || me.game.score !== me.score) return standing(day, me, user);
    const stats = async () => {
        if (me.added) await countGame(me.game);
        return comparison(day, me.game.picks);
    };
    const [list, extra] = await Promise.all([standing(day, me, user), stats().catch(() => null)]);
    return { ...list, ...crowd(extra, list.finished, me.staff) };
}

module.exports = { FRESH, GRACE, GUESTS_A_DAY, KEPT, TOP, counts, finish, fought, guestRow, isStaff, standing, today, userRow };
