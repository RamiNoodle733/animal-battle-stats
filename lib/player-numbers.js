'use strict';

// "Player 37": the first 100 people who finish a day of Extreme Diff with an account get a number for good. It can't be
// bought, earned later or lost. They are one list in the order they finished, a number is a place in that list, and
// joining it is one step inside one document, so two people finishing at the same moment never get the same number.

const PlayerNumbers = require('./models/PlayerNumbers');
const RewardClaim = require('./models/RewardClaim');
const User = require('./models/User');
const { isStaff } = require('./admin');

const MOST = 100;
const LIST = 'extreme-diff';

// The list. The first time anybody asks, it starts with whoever finished a day before there were numbers, in the order
// their first finished day reached their account.
async function everybody() {
    const known = await PlayerNumbers.findById(LIST).lean();
    if (known) return known.players;
    const finished = await RewardClaim.aggregate([
        { $match: { action: 'extreme_diff' } },
        { $group: { _id: '$userId', at: { $min: '$appliedAt' } } },
        { $sort: { at: 1, _id: 1 } }
    ]);
    const users = await User.find({ _id: { $in: finished.map(({ _id }) => _id) } }).select('username role createdAt').lean();
    const players = new Set(users.filter((user) => !isStaff(user)).map(({ _id }) => String(_id)));
    try {
        await PlayerNumbers.create({ _id: LIST, players: finished.map(({ _id }) => _id).filter((id) => players.has(String(id))).slice(0, MOST) });
    } catch (error) {
        if (error?.code !== 11000) throw error; // somebody else asked at the same moment
    }
    return (await PlayerNumbers.findById(LIST).lean()).players;
}

// next: the number the next person gets, or null once all of them are gone. of(id): somebody's number, or null.
async function playerNumbers() {
    const players = await everybody();
    return {
        next: players.length < MOST ? players.length + 1 : null,
        of: (userId) => players.findIndex((id) => id && String(id) === String(userId)) + 1 || null
    };
}

// Somebody just saved a finished day to their account: their number, or null when they were too late. Staff play too,
// and leave the numbers to everybody else.
async function giveNumber(userId, player) {
    const user = player || await User.findById(userId).select('username role createdAt economy.extreme.first').lean();
    if (!Number.isInteger(user?.economy?.extreme?.first)) return null;
    const { next, of } = await playerNumbers();
    if (of(userId) || !next || isStaff(user)) return of(userId);
    await PlayerNumbers.updateOne({ _id: LIST, players: { $ne: user._id }, [`players.${MOST - 1}`]: { $exists: false } }, { $push: { players: user._id } });
    return (await playerNumbers()).of(userId);
}

// A deleted account: nobody else ever gets its number, and no other number changes.
const forgetNumber = (userId) => PlayerNumbers.updateOne({ _id: LIST, players: userId }, { $set: { 'players.$': null } });

module.exports = { LIST, MOST, forgetNumber, giveNumber, playerNumbers };
