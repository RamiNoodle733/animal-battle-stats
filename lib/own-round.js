'use strict';

const crypto = require('node:crypto');
const Round = require('./models/OwnRound');
const User = require('./models/User');
const { cleanName, sameAs } = require('./leagues');
const { findBlockedName, isNameHidden, publicName } = require('./moderation');
const { consumeRateLimit } = require('./distributed-rate-limit');
const { vipSettings, isVip } = require('./vip');
const { OWN_CONNECTION, makingLimit } = require('./allowance.mjs');
const { DAY, dayIndex, calendarDay } = require('./game-day.mjs');
const extreme = require('./extreme');
const { CODE, LONG, LETTERS, FACES } = require('../astro/src/lib/league.mjs');
const { chosen, opponents, guestPlace } = require('../astro/src/lib/own-round.mjs');
const pool = opponents(require('../data/extreme-diff-fighters.json'));
const settings = require('../data/own-rounds.json');

const fields = 'username displayName profileAnimal requiresUsernameChange';
class RoundError extends Error {
    constructor(status, why, message) {
        super(message);
        this.status = status;
        this.why = why;
    }
}

const gone = () => new RoundError(404, 'gone', "This round doesn't exist.");
const stream = owner => Boolean(settings.stream && owner.guest === settings.stream);
const stays = round => stream(round) || settings.kept.includes(round._id);
const live = now => ({ $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date(now) } },
    { _id: { $in: settings.kept } }, ...(settings.stream ? [{ guest: settings.stream }] : [])] });
const cutoff = now => new Date(now - 90 * DAY);
function recent(round, now) {
    if (!round.players || !stays(round)) return round;
    const since = cutoff(now);
    return { ...round, players: round.players.filter(row => row.at >= since) };
}
const expires = now => new Date(now + 90 * DAY);
const hash = key => crypto.createHash('sha256').update('own:' + key).digest('hex');
const accountName = user => !user || isNameHidden(user) ? 'Player' : publicName(user);
const shown = (row, users) => row.user ? accountName(users.get(String(row.user))) :
    (!row.name || findBlockedName(row.name) ? 'Player' : row.name);

// Rounds we made ourselves carry our own name, which nobody else can take.
const makerOf = (round, users) => settings.makers?.[round._id] || shown(round, users);

async function identity({ userId, key }) {
    if (userId) {
        const user = await User.findById(userId).select(fields + ' vip').lean();
        if (user) return { user, owner: { user: user._id }, account: accountName(user) };
    }
    if (typeof key !== 'string' || !/^[\w-]{16,64}$/.test(key)) throw new RoundError(400, 'key', 'Please reload this page.');
    return { owner: { guest: hash(key) }, account: null };
}

const belongs = (row, owner) => owner.user ? String(row.user) === String(owner.user) : row.guest === owner.guest;
const named = row => row.user || row.name;
const compare = (a, b) => b.score - a.score || a.at - b.at;
const best = rows => rows.filter(named).sort(compare);
async function names(rows) {
    const ids = [...new Set(rows.filter(row => row.user).map(row => String(row.user)))];
    const users = ids.length ? await User.find({ _id: { $in: ids } }).select(fields).lean() : [];
    return new Map(users.map(u => [String(u._id), u]));
}

async function opened(round) {
    if (!round) throw gone();
    if (stays(round) && round.expiresAt !== undefined) {
        await Round.updateOne({ _id: round._id, expiresAt: { $exists: true } }, { $unset: { expiresAt: 1 } });
    }
    return round;
}

function byCode(code, now) {
    if (typeof code !== 'string' || !CODE.test(code)) throw gone();
    return { _id: code, ...live(now) };
}

async function read(code, now, projection) {
    return opened(await Round.findOne(byCode(code, now),
        projection && { ...projection, guest: 1, expiresAt: 1 }).lean());
}

// Only the standings need the full roster. Pick the first high score in the database
// so a crowd opening a link, or a maker with 50 rounds, receives just the leaders.
function summaries(filter, now, visitor) {
    const permanent = [{ $in: ['$_id', settings.kept] }];
    if (settings.stream) permanent.push({ $eq: ['$guest', settings.stream] });
    const field = visitor?.user ? 'user' : 'guest';
    return Round.aggregate([
        { $match: filter },
        ...(!visitor ? [{ $sort: { at: -1 } }, { $limit: 50 }] : []),
        { $set: { players: { $cond: [{ $or: permanent },
            { $filter: { input: '$players', cond: { $gte: ['$$this.at', cutoff(now)] } } }, '$players'] } } },
        { $project: {
            guest: 1, user: 1, name: 1, fights: 1, expiresAt: 1,
            ...(visitor && { played: { $in: [visitor[field], { $ifNull: ['$players.' + field, []] }] } }),
            rows: { $filter: { input: '$players', cond: { $or: ['$$this.user', '$$this.name'] } } }
        } },
        { $project: {
            guest: 1, user: 1, name: 1, fights: 1, expiresAt: 1, played: 1, count: { $size: '$rows' },
            lead: { $reduce: { input: '$rows', initialValue: null, in: { $cond: [{ $or: [
                { $eq: ['$$value', null] }, { $gt: ['$$this.score', '$$value.score'] },
                { $and: [{ $eq: ['$$this.score', '$$value.score'] }, { $lt: ['$$this.at', '$$value.at'] }] }
            ] }, '$$this', '$$value'] } } }
        } }
    ]);
}

async function preview(code, now = Date.now()) {
    const round = await read(code, now, { name: 1, user: 1, fights: { $slice: 1 } });
    return { maker: makerOf(round, await names([round])), first: round.fights[0].slug };
}

async function mine(sent, now = Date.now()) {
    const { owner, account } = await identity(sent);
    const all = await summaries({ ...owner, ...live(now) }, now);
    const users = await names(all.map(round => round.lead).filter(Boolean));
    return { account, rounds: all.map(round => ({
        code: round._id, slugs: round.fights.map(f => f.slug), count: round.count,
        lead: round.lead ? { name: shown(round.lead, users), score: round.lead.score } : null
    })) };
}

async function make(sent, now = Date.now()) {
    const fights = chosen(sent.slugs, pool);
    if (!fights) throw new RoundError(400, 'animals', 'Pick 7 different animals from the list.');
    const { user, owner } = await identity(sent);
    const name = user ? undefined : cleanName(sent.name, LONG.name);
    const enabled = Boolean(vipSettings());
    const max = stream(owner) ? 10 : makingLimit(user, enabled, isVip(user, now));
    const allow = async (scope, id, limit) => (await consumeRateLimit({
        scope, identity: String(id), max: limit, windowMs: DAY, now: new Date(dayIndex(now) * DAY)
    })).allowed;
    if (max !== null && !await allow('own-make', owner.user || owner.guest, max)) {
        if (stream(owner)) throw new RoundError(429, 'busy', 'You made 10 rounds today.');
        if (!user) throw new RoundError(429, 'guest', 'That was your round for today. Make a free account and make 3 a day.');
        if (enabled) throw new RoundError(429, 'vip', "That's 3 rounds today. VIP makes as many as you like.");
        throw new RoundError(429, 'busy', "That's a lot of rounds for one day. Try again tomorrow.");
    }
    if (!user && !stream(owner) && !await allow('own-net', sent.address, OWN_CONNECTION)) {
        throw new RoundError(429, 'guest', 'Too many rounds were made from here today. With a free account you can still make yours.');
    }
    for (let attempt = 0; attempt < 5; attempt++) {
        const code = Array.from({ length: 7 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
        try {
            const round = { _id: code, ...owner, fights, at: new Date(now), ...(!user && { name }) };
            if (!user && !stays(round)) round.expiresAt = expires(now);
            await Round.create(round);
            return { code };
        } catch (error) {
            if (error.code !== 11000) throw error;
        }
    }
    throw new Error('No available round code.');
}

async function table(round, owner, now = Date.now()) {
    round = recent(round, now);
    const rows = best(round.players);
    const own = round.players.find(row => belongs(row, owner));
    const place = own && named(own) ? rows.indexOf(own) + 1 : null;
    // The first score can be outside the top 100 or different from a practice score.
    const needsName = Boolean(own && !named(own));
    const visible = rows.slice(0, 100);
    if (place > visible.length) visible.push(own);
    const users = await names(visible);
    return {
        count: rows.length, place,
        played: Boolean(own), needsName,
        ...(needsName && { guestPlace: guestPlace(rows, own.score) }),
        rows: visible.map(row => ({
            name: shown(row, users), animal: row.animal, score: row.score,
            you: belongs(row, owner), made: Boolean(round.user || round.guest) && belongs(row, round)
        }))
    };
}

async function see(sent, now = Date.now()) {
    const { owner } = await identity(sent);
    const [summary] = await summaries(byCode(sent.code, now), now, owner);
    const round = await opened(summary);
    const lead = round.lead;
    const users = await names(lead ? [round, lead] : [round]);
    return {
        maker: makerOf(round, users), first: round.fights[0].slug,
        lead: lead ? { name: shown(lead, users), score: lead.score, you: belongs(lead, owner) } : null,
        played: round.played, made: belongs(round, owner)
    };
}

async function scores(sent, now = Date.now()) {
    const round = await read(sent.code, now);
    const { owner } = await identity(sent);
    return table(round, owner, now);
}

async function play(sent, now = Date.now()) {
    return { fights: (await read(sent.code, now, { fights: 1 })).fights };
}

async function record(sent, now, submit) {
    const { code, picks } = sent;
    const stored = await read(code, now);
    let round = recent(stored, now);
    const { owner } = await identity(sent);
    const had = round.players.find(row => belongs(row, owner));
    const filter = { _id: code, ...live(now) };
    const extend = round.guest && !stays(round) && round.expiresAt;
    const touch = extend ? { $max: { expiresAt: expires(now) } } : {};
    let saved;
    const played = submit && extreme.fightAll(round.fights, picks, await extreme.loadFighters(), extreme.dayNumber(now));
    if (submit && !played) throw new RoundError(400, 'picks', 'Those picks cannot fight here.');
    if (stored.players.length !== round.players.length) {
        // Pull by date, never replace a roster that another visitor may have just joined.
        await Round.updateOne(filter, { $pull: { players: { at: { $lt: cutoff(now) } } } });
    }
    if (submit && !had) {
        const animal = picks.find(Boolean) || FACES[0];
        const player = { ...owner, animal, score: played.score, at: new Date(now) };
        // Save before asking for a guest name. A retry or practice game can never improve it.
        saved = await Round.findOneAndUpdate({ ...filter, players: { $not: { $elemMatch: owner } } },
            { ...touch, $push: { players: player } }, { returnDocument: 'after' }).lean();
    } else if (!submit && had && !named(had)) {
        const name = cleanName(sent.name, LONG.name);
        const same = sameAs(name);
        saved = await Round.findOneAndUpdate({ ...filter, 'players.same': { $ne: same },
            players: { $elemMatch: { ...owner, name: null } } },
            { $set: { 'players.$[row].name': name, 'players.$[row].same': same, 'players.$[row].at': new Date(now) } },
            { arrayFilters: [{ 'row.guest': owner.guest }], returnDocument: 'after' }).lean();
        if (!saved) {
            round = await read(code, now);
            if (round.players.some(row => belongs(row, owner) && !named(row))) {
                throw new RoundError(409, 'taken', 'Somebody here has that name. Add something to it.');
            }
        }
    } else if (submit && had && extend) await Round.updateOne(filter, touch);
    if (saved) {
        round = saved;
        if (round.user && !belongs(round, owner) && (!submit || owner.user)) {
            await require('./news').tell('round', { code, to: round.user, now });
        }
    } else if (!had) round = await read(code, now);
    return table(round, owner, now);
}

// Read the standings again when the bell opens, so hidden names and removed accounts disappear there too.
async function newsWords(notices, now = Date.now()) {
    const rounds = await Round.find({ _id: { $in: notices.map(n => n.href.split('/').pop()) } }).lean();
    const messages = new Map();
    const summaries = notices.map(n => {
        const round = rounds.find(r => n.href === '/round/' + r._id);
        if (!round) return null;
        const rows = best(recent(round, now).players);
        const visitors = rows.filter(row => !belongs(row, round) && calendarDay(+row.at) === calendarDay(+n.createdAt));
        return visitors.length && { n, count: visitors.length, leader: visitors.length === 1 ? visitors[0] : rows[0] };
    }).filter(Boolean);
    const users = await names(summaries.map(s => s.leader));
    for (const { n, count, leader } of summaries) {
        const name = shown(leader, users);
        messages.set(n._id, count === 1 ? name + ' played your round: ' + leader.score + '.' :
            count + ' people played your round. ' + name + ' leads with ' + leader.score + '.');
    }
    return messages;
}

module.exports = { ErrorType: RoundError, preview, newsWords, table,
    ACTIONS: { mine, make, see, play, scores, finish: (sent, now = Date.now()) => record(sent, now, true),
        name: (sent, now = Date.now()) => record(sent, now, false) } };
