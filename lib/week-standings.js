'use strict';

const User = require('./models/User');

async function standings(n, mail = false) {
    // Each account contributes exactly one score, including players already in the next week.
    const board = await User.aggregate([
        { $match: { $or: [{ 'week.n': n }, { 'previousWeek.n': n }] } },
        { $project: { score: { $cond: [{ $eq: ['$week.n', n] }, '$week', '$previousWeek'] },
            username: 1, displayName: 1, requiresUsernameChange: 1, profileAnimal: 1, mutedUntil: 1,
            ...(mail && { emailVerified: 1, emailNotifications: 1, email: 1 }) } },
        { $match: { 'score.xp': { $gt: 0 } } },
        { $sort: { 'score.xp': -1, 'score.at': 1, _id: 1 } }
    ]);
    for (const player of board) player.xp = player.score.xp;
    return board;
}

module.exports = { standings };
