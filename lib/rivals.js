'use strict';

// Rivals: the players somebody wants to beat in Extreme Diff. There is nothing to accept and nobody can send
// anything, so all it does is put two scores side by side. A list is seen by its owner alone, and the person
// on it can see who added them. Everything shown about a rival is already on their public profile.

const User = require('./models/User');
const { dayIndex, extremeState, normalizeEconomy } = require('./economy');
const { LEVEL_FIELDS, levelBadge } = require('./xpSystem');
const { placeOf } = require('./grounds');
const { publicLooks } = require('./player-profile');
const { nameQuery } = require('./names');
const { isNameHidden, publicName, publicUsername } = require('./moderation');

const MOST = 20;
// How many people who added you are shown at once.
const NEWEST = 3;
const FIELDS = `vip username displayName profileAnimal ${LEVEL_FIELDS} economy requiresUsernameChange`;

class RivalError extends Error {
    constructor(status, message) {
        super(message);
        this.name = 'RivalError';
        this.status = status;
    }
}

// Days both of them finished: how often each one scored more.
function versus(mine = [], theirs = []) {
    const scores = new Map(mine.map(([day, score]) => [day, score]));
    const count = { won: 0, lost: 0, tied: 0 };
    for (const [day, score] of theirs) {
        if (!scores.has(day)) continue;
        const own = scores.get(day);
        count[own > score ? 'won' : own < score ? 'lost' : 'tied'] += 1;
    }
    return count;
}

const daysOf = (economy) => (Array.isArray(economy?.extreme?.days) ? economy.extreme.days : []);

function rivalView(user, mine, now) {
    const eco = normalizeEconomy(user.economy, dayIndex(now));
    const { day, streak } = extremeState(eco, now);
    const days = daysOf(eco);
    const [last, score, grades] = days.at(-1) || [];
    return {
        ...require('./player-profile').publicSigns(user),
        username: publicUsername(user),
        displayName: publicName(user),
        animal: user.profileAnimal || null,
        ...levelBadge(user),
        place: placeOf(user),
        title: publicLooks(user).title,
        streak,
        today: last === day ? { score, grades } : null,
        ...versus(mine, days)
    };
}

// Today's best on top, then the ones who still have to play, longest streak first.
const byToday = (a, b) => (b.today?.score ?? -1) - (a.today?.score ?? -1) || b.streak - a.streak || a.displayName.localeCompare(b.displayName);

async function listRivals(userId, now = Date.now(), player) {
    const me = player !== undefined ? player : await User.findById(userId).select('+rivals economy').lean();
    if (!me) throw new RivalError(404, 'User not found');
    const ids = me.rivals || [];
    const [rivals, added] = await Promise.all([
        ids.length ? User.find({ _id: { $in: ids } }).select(FIELDS).lean() : [],
        User.find({ rivals: me._id, _id: { $nin: ids } }).select(FIELDS).sort({ _id: -1 }).limit(NEWEST).lean()
    ]);
    const mine = daysOf(me.economy);
    const medal = await require('./week-winner').medals(now);
    const seen = (list) => list.filter((user) => !isNameHidden(user)).map((user) => ({ ...rivalView(user, mine, now), ...medal(user) }));
    return { most: MOST, rivals: seen(rivals).sort(byToday), added: seen(added) };
}

const exactly = (text) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

// By username, or by the name on their profile when only one player has it.
async function findPlayer(name) {
    const text = String(name || '').trim().replace(/^@/, '').slice(0, 40);
    if (!text) throw new RivalError(400, 'Type their username.');
    const user = await User.findOne(nameQuery(text)).select(FIELDS).lean();
    if (user) return user;
    const named = (await User.find({ displayName: exactly(text) }).select(FIELDS).limit(3).lean()).filter((each) => !isNameHidden(each));
    if (named.length > 1) throw new RivalError(409, 'A few players have that name. Use the @name on their profile.');
    if (!named.length) throw new RivalError(404, 'No player has that name. Check the spelling.');
    return named[0];
}

async function setRival(userId, name, on, now = Date.now()) {
    const them = await findPlayer(name);
    if (String(them._id) === String(userId)) throw new RivalError(400, 'That’s you. Add somebody you want to beat.');
    if (!on) {
        await User.updateOne({ _id: userId }, { $pull: { rivals: them._id } });
    } else {
        if (isNameHidden(them)) throw new RivalError(404, 'No player has that name. Check the spelling.');
        // The limit is part of the question, so two taps at once can't go past it.
        const { matchedCount } = await User.updateOne(
            { _id: userId, $or: [{ rivals: them._id }, { [`rivals.${MOST - 1}`]: { $exists: false } }] },
            { $addToSet: { rivals: them._id } }
        );
        if (!matchedCount) throw new RivalError(409, `You can have ${MOST} rivals. Take one off your list first.`);
    }
    return { ...await listRivals(userId, now), name: publicName(them) };
}

// What a signed-in visitor sees on somebody's profile: whether they are a rival, and who scored more so far.
async function betweenUs(userId, them, player) {
    const me = player !== undefined ? player : await User.findById(userId).select('+rivals economy.extreme').lean();
    if (!me || String(me._id) === String(them._id)) return null;
    return { rival: (me.rivals || []).some((id) => String(id) === String(them._id)), ...versus(daysOf(me.economy), daysOf(them.economy)) };
}

module.exports = { MOST, RivalError, betweenUs, listRivals, setRival, versus };
