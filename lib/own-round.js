'use strict';

const crypto = require('node:crypto');
const Round = require('./models/OwnRound');
const User = require('./models/User');
const { cleanName, sameAs } = require('./leagues');
const { findBlockedName, isNameHidden, publicName } = require('./moderation');
const { consumeRateLimit } = require('./distributed-rate-limit');
const { vipSettings, isVip } = require('./vip');
const { OWN_CONNECTION, makingLimit } = require('./allowance.mjs');
const { DAY, dayNumber } = require('./game-day.mjs');
const { fightAll, loadFighters } = require('./extreme');
const { CODE, LONG, LETTERS, FACES } = require('../astro/src/lib/league.mjs');
const { chosen, opponents } = require('../astro/src/lib/own-round.mjs');
const pool = opponents(require('../data/extreme-diff-fighters.json'));

const fields = 'username displayName profileAnimal requiresUsernameChange';
class RoundError extends Error {
    constructor(status, why, message) {
        super(message);
        this.status = status;
        this.why = why;
    }
}

const gone = () => new RoundError(404, 'gone', "This round doesn't exist.");
const live = now => ({ $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date(now) } }] });
const expires = now => new Date(now + 90 * DAY);
const hash = key => crypto.createHash('sha256').update('own:' + key).digest('hex');
const accountName = user => !user || isNameHidden(user) ? 'Player' : publicName(user);
const shown = (row, users) => row.user ? accountName(users.get(String(row.user))) :
    (!row.name || findBlockedName(row.name) ? 'Player' : row.name);

async function identity({ userId, key }) {
    if (userId) {
        const user = await User.findById(userId).select(fields + ' vip').lean();
        if (user) return { user, owner: { user: user._id }, account: accountName(user) };
    }
    if (typeof key !== 'string' || !/^[\w-]{16,64}$/.test(key)) throw new RoundError(400, 'key', 'Please reload this page.');
    return { owner: { guest: hash(key) }, account: null };
}

const belongs = (row, owner) => owner.user ? String(row.user) === String(owner.user) : row.guest === owner.guest;
const named = row => !row.moved && (row.user || row.name);
const best = rows => rows.filter(named).sort((a, b) => b.score - a.score || a.at - b.at);
async function names(rows) {
    const ids = [...new Set(rows.filter(row => row.user).map(row => String(row.user)))];
    const users = ids.length ? await User.find({ _id: { $in: ids } }).select(fields).lean() : [];
    return new Map(users.map(u => [String(u._id), u]));
}

async function read(code, now, projection) {
    if (typeof code !== 'string' || !CODE.test(code)) throw gone();
    const round = await Round.findOne({ _id: code, ...live(now) }, projection).lean();
    if (!round) throw gone();
    return round;
}

async function preview(code, now = Date.now()) {
    const round = await read(code, now, { name: 1, user: 1, fights: { $slice: 1 } });
    return { maker: shown(round, await names([round])), first: round.fights[0].slug };
}

async function mine(sent, now = Date.now()) {
    const { owner, account } = await identity(sent);
    const all = await Round.find({ ...owner, ...live(now) }).sort({ at: -1 }).lean();
    const leaders = all.map(round => best(round.players)[0]);
    const users = await names(leaders.filter(Boolean));
    return { account, rounds: all.map((round, i) => ({
        code: round._id, slugs: round.fights.map(f => f.slug), count: round.players.filter(named).length,
        lead: leaders[i] ? { name: shown(leaders[i], users), score: leaders[i].score } : null
    })) };
}

async function make(sent, now = Date.now()) {
    const fights = chosen(sent.slugs, pool);
    if (!fights) throw new RoundError(400, 'animals', 'Pick 7 different animals from the list.');
    const { user, owner } = await identity(sent);
    const name = user ? undefined : cleanName(sent.name, LONG.name);
    const enabled = Boolean(vipSettings());
    const max = makingLimit(user, enabled, isVip(user, now));
    const allow = async (scope, id, limit) => (await consumeRateLimit({
        scope, identity: String(id), max: limit, windowMs: DAY, now: new Date(now)
    })).allowed;
    if (max !== null && !await allow('own-make', owner.user || owner.guest, max)) {
        if (!user) throw new RoundError(429, 'guest', 'That was your round for today. Make a free account and make 3 a day.');
        if (enabled) throw new RoundError(429, 'vip', "That's 3 rounds today. VIP makes as many as you like.");
        throw new RoundError(429, 'busy', "That's a lot of rounds for one day. Try again tomorrow.");
    }
    if (!user && !await allow('own-net', sent.address, OWN_CONNECTION)) {
        throw new RoundError(429, 'guest', 'Too many rounds were made from here today. With a free account you can still make yours.');
    }
    for (let attempt = 0; attempt < 5; attempt++) {
        const code = Array.from({ length: 7 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
        try {
            await Round.create({ _id: code, ...owner, fights, at: new Date(now), ...(!user && { name, expiresAt: expires(now) }) });
            return { code };
        } catch (error) {
            if (error.code !== 11000) throw error;
        }
    }
    throw new Error('No available round code.');
}

async function table(round, owner) {
    const rows = best(round.players);
    const users = await names(rows);
    const own = round.players.find(row => belongs(row, owner));
    return {
        played: Boolean(own), needsName: Boolean(own && !named(own)),
        rows: rows.map(row => ({
            name: shown(row, users), animal: row.animal, score: row.score,
            you: belongs(row, owner), made: Boolean(round.user || round.guest) && belongs(row, round)
        }))
    };
}

async function see(sent, now = Date.now()) {
    const { owner } = await identity(sent);
    const round = await read(sent.code, now);
    const lead = best(round.players)[0];
    const users = await names(lead ? [round, lead] : [round]);
    return {
        maker: shown(round, users), first: round.fights[0].slug,
        lead: lead ? { name: shown(lead, users), score: lead.score, you: belongs(lead, owner) } : null,
        played: round.players.some(row => belongs(row, owner)), made: belongs(round, owner)
    };
}

async function scores(sent, now = Date.now()) {
    const round = await read(sent.code, now);
    const { owner } = await identity(sent);
    return table(round, owner);
}

async function play(sent, now = Date.now()) {
    return { fights: (await read(sent.code, now, { fights: 1 })).fights };
}

async function record(sent, now, submit) {
    const { code, picks } = sent;
    let round = await read(code, now);
    const { owner } = await identity(sent);
    const had = round.players.find(row => belongs(row, owner));
    const filter = { _id: code, ...live(now) };
    const touch = round.guest ? { $max: { expiresAt: expires(now) } } : {};
    let saved;
    const played = submit && fightAll(round.fights, picks, await loadFighters());
    if (submit && !played) throw new RoundError(400, 'picks', 'Those picks cannot fight here.');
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
    } else if (submit && had && round.guest) await Round.updateOne(filter, touch);
    if (saved) {
        round = saved;
        if (round.user && !belongs(round, owner) && (!submit || owner.user)) {
            await require('./news').tell('round', { code, to: round.user, now });
        }
    } else if (!had) round = await read(code, now);
    return table(round, owner);
}

// Read the standings again when the bell opens, so hidden names and removed accounts disappear there too.
async function newsWords(notices) {
    const rounds = await Round.find({ _id: { $in: notices.map(n => n.href.split('/').pop()) } }).lean();
    const messages = new Map();
    const summaries = notices.map(n => {
        const round = rounds.find(r => n.href === '/round/' + r._id);
        if (!round) return null;
        const rows = best(round.players);
        const visitors = rows.filter(row => !belongs(row, round) && dayNumber(+row.at) === dayNumber(+n.createdAt));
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
