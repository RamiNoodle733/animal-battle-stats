'use strict';

const { LEVEL_FIELDS, levelBadge } = require('./xpSystem');

// Leagues: friends who play Extreme Diff in one table, every day (astro/src/lib/league.mjs). Whoever starts one sends its
// link, and whoever opens it types a name and is in: no account, nothing to accept. A guest is known by a key that only
// their browser has, a player by their account on all their devices. Nothing a browser says about a score is read: the
// picks are fought again (lib/extreme.js), and the first game of a day is the one that stays.
// The same friends have a second table for Rare Spawn (`kind: 'rare'`), where every answer is judged again (lib/rare.js).

const crypto = require('node:crypto');
const League = require('./models/League');
const LeagueMember = require('./models/LeagueMember');
const User = require('./models/User');
const { placeOf } = require('./grounds');
const { consumeRateLimit } = require('./distributed-rate-limit');
const { dayNumber, loadFighters } = require('./extreme');
const { packGrades } = require('./extreme-pay.mjs');
const { findBlockedName } = require('./moderation');
const { contactIn, nameWarning } = require('../astro/src/lib/contact.mjs');
const { checkRares } = require('./rare');
const { counts, fought } = require('./world');
const { CODE, FACES, LETTERS, LONG, MINE, MOST, ROWS, VIEWS, inView, standings, winner } = require('../astro/src/lib/league.mjs');

const DAY = 86400000;
const KEY = /^[\w-]{16,64}$/;
// A school or an office shares one connection.
const STARTS_A_DAY = 20;
const JOINS_A_DAY = 400;
const { weekOf } = require('../astro/src/lib/week.mjs');
const TWO_WEEKS = 15; // Include Monday played ahead of the global cutoff.

const WRONG = {
    name: [400, 'Pick another name.'],
    key: [400, 'This browser can’t be told apart from others.'],
    gone: [404, 'This league doesn’t exist.'],
    taken: [409, 'Somebody here has that name. Add something to it.'],
    full: [409, 'This league is full.'],
    many: [429, 'That’s a lot of leagues for one day. Try again tomorrow.'],
    yours: [403, 'Only whoever started a league can do that.']
};
class LeagueError extends Error {
    constructor(why) {
        super(WRONG[why][1]);
        this.name = 'LeagueError';
        this.why = why;
        this.status = WRONG[why][0];
    }
}

const isCode = (code) => typeof code === 'string' && CODE.test(code);
const hash = (code, who) => `${code}:${crypto.createHash('sha256').update(`${code}:${who}`).digest('hex').slice(0, 32)}`;
const guestId = (code, key) => (typeof key === 'string' && KEY.test(key) ? hash(code, key) : null);
const freshId = (code) => `${code}:${crypto.randomBytes(16).toString('hex')}`;
const short = (_id) => _id.split(':')[1].slice(0, 12);

// A name the way it is kept. Many players are kids, so it goes through the same rules as a name on an account.
function cleanName(text, most) {
    if (contactIn(text, { name: true })) {
        const error = new LeagueError('name');
        error.message = nameWarning;
        throw error;
    }
    const name = (typeof text === 'string' ? text : '').slice(0, 200).normalize('NFC').replace(/\s+/g, ' ').replace(/\p{C}/gu, '').trim();
    if (!/[\p{L}\p{N}]/u.test(name) || /\p{M}{3,}/u.test(name) || [...name].length > most || findBlockedName(name, { newName: true })) throw new LeagueError('name');
    return name;
}
const sameAs = (name) => name.normalize('NFKC').toLocaleLowerCase('en').replace(/\s+/g, '');
const shown = (name) => (findBlockedName(name) ? 'Player' : name);

async function faceOf(animal) {
    if (typeof animal === 'string') {
        if (FACES.includes(animal)) return animal;
        const { land, water } = await loadFighters();
        if (land.has(animal) || water.has(animal)) return animal;
    }
    return FACES[crypto.randomInt(FACES.length)];
}

async function allow(scope, address, max, now) {
    const { allowed } = await consumeRateLimit({ scope, identity: `net:${address}`, max, windowMs: DAY, now: new Date(now) });
    if (!allowed) throw new LeagueError('many');
}

const accountOf = (userId) => (userId ? User.findById(userId).select('economy.extreme.days economy.rare.days pastScores').lean() : null);

// Where a member's days of a game are: Extreme Diff's in the row itself, Rare Spawn's in `rare`, with the same four fields.
const IN = { extreme: '', rare: 'rare.' };
const gameOf = (kind) => (kind === 'rare' ? 'rare' : 'extreme');
const part = (row, kind) => (kind === 'rare' ? { days: [], sum: 0, played: 0, last: -1, ...row.rare } : row);
const fields = (kind, all) => Object.fromEntries(Object.entries(all).map(([name, value]) => [`${IN[kind]}${name}`, value]));

// The same person twice in one league: as themselves, and as the guest they were on another device.
async function merge(kept, guest) {
    const set = {};
    for (const kind of Object.keys(IN)) {
        const had = part(kept, kind);
        const more = part(guest, kind).days.filter(([day]) => !had.days.some(([other]) => other === day));
        if (!more.length) continue;
        const days = [...had.days, ...more].sort((a, b) => a[0] - b[0]);
        const now = { days, sum: had.sum + more.reduce((total, [, score]) => total + score, 0), played: had.played + more.length, last: days.at(-1)[0] };
        Object.assign(set, fields(kind, now));
        if (kind === 'rare') kept.rare = now; else Object.assign(kept, now);
    }
    if (Object.keys(set).length) await LeagueMember.updateOne({ _id: kept._id }, { $set: set });
    await League.updateOne({ _id: kept.league, by: short(guest._id) }, { $set: { by: short(kept._id) } });
    await LeagueMember.deleteOne({ _id: guest._id, user: null });
}

// Every league this person is in, one row each. What a browser joined before its owner logged in goes over to the account.
async function places(user, key, codes) {
    const ids = [...new Set((Array.isArray(codes) ? codes : []).filter(isCode))].slice(0, 2 * MINE).map((code) => guestId(code, key)).filter(Boolean);
    const rows = await LeagueMember.find(user ? { $or: [{ user: user._id }, { _id: { $in: ids }, user: null }] } : { _id: { $in: ids } }).sort({ at: 1 }).lean();
    if (!user) return rows;
    const own = new Map(rows.filter((row) => row.user).map((row) => [row.league, row]));
    for (const row of rows.filter((each) => !each.user)) {
        if (own.has(row.league)) await merge(own.get(row.league), row);
        else {
            await require('./indexes').waitForIndexes(LeagueMember);
            await LeagueMember.updateOne({ _id: row._id, user: null }, { $set: { user: user._id } });
            own.set(row.league, { ...row, user: user._id });
        }
    }
    return [...own.values()].sort((a, b) => a.at - b.at);
}

// Today's finished game: the one on their account, or what these picks come to. Null when there is none, or when it could
// never have been played like that.
async function finishedToday(user, game, now, kind) {
    const today = dayNumber(now);
    const saved = (user?.economy?.[kind]?.days || []).find(([day]) => day === today);
    if (saved) return { day: today, score: saved[1], grades: saved[2] };
    if (kind === 'rare') {
        const [checked] = game?.day === today ? checkRares([game], now) : [];
        return checked ? { day: today, score: checked.points, grades: checked.kinds } : null;
    }
    if (!game || Object.hasOwn(user?.pastScores || {}, game.day) || !counts(game.day, now)) return null;
    const played = await fought(game.day, game.picks, now);
    return played && { day: played.day, score: played.score, grades: packGrades(played.grades) };
}

// (a row that has never seen this game has no `last` for it yet)
const record = (row, { day, score, grades }, kind) => (part(row, kind).last >= day ? null : LeagueMember.updateOne(
    { _id: row._id, ...fields(kind, { last: { $not: { $gte: day } } }) },
    { $push: fields(kind, { days: { $each: [[day, score, grades]] } }), $inc: fields(kind, { sum: score, played: 1 }), $set: fields(kind, { last: day }) }
));

// The tables of these leagues today. `mine`: the rows of the person who is asking.
async function tables(codes, mine, now, kind, today = dayNumber(now)) {
    if (!codes.length) return [];
    const [leagues, members] = await Promise.all([
        League.find({ _id: { $in: codes } }).lean(),
        LeagueMember.find({ league: { $in: codes } }, { league: 1, user: 1, name: 1, animal: 1, ...fields(kind, { sum: 1, played: 1, days: { $slice: -TWO_WEEKS } }) }).lean()
    ]);
    // League rows already use place for three ranks. Keep that contract and
    // attach only the public appearance to the person, never their account ID.
    const ids = members.map(row => row.user).filter(Boolean);
    const users = ids.length ? await User.find({ _id: { $in: ids } }).select(`vip ${LEVEL_FIELDS} economy.place economy.extreme.sets`).lean() : [];
    const medal = await require('./week-winner').medals();
    const byId = new Map(users.map(user => [String(user._id), { ...medal(user), ...levelBadge(user), place: placeOf(user), ...require('./player-profile').publicSigns(user) }]));
    const looks = new Map(members.map(row => [short(row._id), byId.get(String(row.user)) || null]));
    return codes.map((code) => {
        const league = leagues.find(({ _id }) => _id === code);
        if (!league) return null;
        const own = mine.find((row) => row.league === code);
        const you = own ? short(own._id) : null;
        const people = members.filter((row) => row.league === code).map((row) => { const { days, sum, played } = part(row, kind); return { id: short(row._id), name: shown(row.name), animal: row.animal, days, sum, played }; });
        const rows = standings(people, today, weekOf(now));
        const sent = new Set(VIEWS.flatMap((view) => inView(rows, view).slice(0, ROWS)));
        return {
            code,
            name: shown(league.name),
            day: today,
            count: people.length,
            you,
            yours: Boolean(you) && league.by === you,
            rows: rows.filter((row) => sent.has(row) || row.id === you)
                .map(row => ({ ...row, person: looks.get(row.id) || { place: null } })),
            last: winner(people, today, weekOf(now))
        };
    }).filter(Boolean);
}

// What the game's page shows: the leagues this person is in, with today's game counted in each of them, and the one whose
// link they opened (`look`), as long as they aren't in it.
async function see({ userId, key, codes, look, game, kind: sent }, now = Date.now()) {
    const kind = gameOf(sent);
    const user = await accountOf(userId);
    const mine = await places(user, key, codes);
    const played = mine.length ? await finishedToday(user, game, now, kind) : null;
    if (played) await Promise.all(mine.map((row) => record(row, played, kind)));
    const inside = mine.map(({ league }) => league);
    const outside = isCode(look) && !inside.includes(look) ? [look] : [];
    const all = await tables([...inside, ...outside], mine, now, kind);
    return { leagues: all.filter(({ you }) => you), look: all.find(({ you }) => !you) || null };
}

// `id` is only given to whoever starts a league, and never taken from a browser.
async function join({ userId, key, codes, code, name, animal, game, kind, address }, now = Date.now(), id = null) {
    if (!isCode(code) || !await League.exists({ _id: code })) throw new LeagueError('gone');
    if (!guestId(code, key)) throw new LeagueError('key');
    await require('./indexes').waitForIndexes(LeagueMember);
    const user = await accountOf(userId);
    if (!(await places(user, key, [code])).some(({ league }) => league === code)) {
        const called = cleanName(name, LONG.name);
        await allow('league-join', address, JOINS_A_DAY, now);
        const [people, leagues] = await Promise.all([LeagueMember.countDocuments({ league: code }), user ? LeagueMember.countDocuments({ user: user._id }) : 0]);
        if (people >= MOST) throw new LeagueError('full');
        if (leagues >= MINE) throw new LeagueError('many');
        const _id = user ? id || freshId(code) : guestId(code, key);
        try {
            await LeagueMember.create({ _id, league: code, user: user?._id || null, name: called, same: sameAs(called), animal: await faceOf(animal), at: new Date(now) });
        } catch (error) {
            if (error?.code !== 11000) throw error;
            if (!await LeagueMember.exists(user ? { user: user._id, league: code } : { _id })) throw new LeagueError('taken'); // or they tapped twice, and are in
        }
    }
    return { code, ...await see({ userId, key, codes: [...(Array.isArray(codes) ? codes : []), code], game, kind }, now) };
}

async function start({ title, ...sent }, now = Date.now()) {
    const name = cleanName(title, LONG.title);
    cleanName(sent.name, LONG.name);
    if (!guestId('', sent.key)) throw new LeagueError('key');
    await allow('league-start', sent.address, STARTS_A_DAY, now);
    for (let turn = 0; turn < 5; turn += 1) {
        const code = Array.from({ length: 7 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
        const id = sent.userId ? freshId(code) : guestId(code, sent.key);
        try {
            await League.create({ _id: code, name, by: short(id), at: new Date(now) });
        } catch (error) {
            if (error?.code === 11000) continue; // that code is a league already
            throw error;
        }
        return join({ ...sent, code }, now, id);
    }
    throw new Error('No free code for a league');
}

async function leave({ userId, key, codes, code, game, kind }, now = Date.now()) {
    const row = isCode(code) && (await places(await accountOf(userId), key, [code])).find(({ league }) => league === code);
    if (row) await LeagueMember.deleteOne({ _id: row._id });
    return see({ userId, key, codes, game, kind }, now);
}

// Whoever started a league can take somebody out of it, by the short id in its table.
async function out({ userId, key, codes, code, id, game, kind }, now = Date.now()) {
    const row = isCode(code) && (await places(await accountOf(userId), key, [code])).find(({ league }) => league === code);
    const league = row && await League.findById(code).lean();
    if (!league || league.by !== short(row._id) || id === league.by) throw new LeagueError('yours');
    const them = (await LeagueMember.find({ league: code }, { _id: 1 }).lean()).find(({ _id }) => short(_id) === id);
    if (them) await LeagueMember.deleteOne({ _id: them._id });
    return see({ userId, key, codes, game, kind }, now);
}

// For the picture in a chat app (server/league-card.js).
const table = async (code, now = Date.now(), day) => (isCode(code) ? (await tables([code], [], now, 'extreme', day))[0] || null : null);

module.exports = { ACTIONS: { see, start, join, leave, out }, JOINS_A_DAY, LeagueError, STARTS_A_DAY, cleanName, sameAs, table };
