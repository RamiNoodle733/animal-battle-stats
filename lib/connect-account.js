'use strict';

const User = require('./models/User');
const Round = require('./models/GameRound');
const Extreme = require('./models/ExtremeRound');
const Finish = require('./models/ExtremeFinish');
const Ton = require('./models/TonRun');
const Member = require('./models/LeagueMember');
const OwnRound = require('./models/OwnRound');
const Comment = require('./models/Comment');
const Chat = require('./models/ChatMessage');
const Notice = require('./models/Notice');
const { addGames } = require('./game-record.mjs');

function original(user, provider, id) {
    return Boolean(id && !user.password && !user.passwordChangedAt && user.signupMethod === provider &&
        user.firstProviderId === id && user.authProviders?.some(p => p.provider === provider && p.providerUserId === id));
}

// Paid daily games also have replay rows. Use the same deduplication as the lifetime record.
async function fewerThanThree(user, session = null) {
    const economy = user.economy || {};
    const daily = economy.extreme?.played || 0;
    const extra = economy.rounds?.played || 0;
    const recorded = ['mystery', 'rare', 'lion'].reduce((n, game) => n + (economy[game]?.played || 0), 0);
    if (daily + extra + recorded + (economy.ton?.runs || 0) >= 3) return false;
    const u = user._id;
    const extreme = await Extreme.find({ u }, 'slot').limit(3).session(session).lean();
    const days = extreme.filter(row => row.slot === 0).length;
    const played = Math.max(days, daily) + Math.max(extreme.length - days, extra);
    if (played >= 3) return false;
    const rows = await Round.find({ u }).limit(3).session(session).lean();
    if (rows.length + played >= 3) return false;
    const stats = addGames(rows, { economy });
    for (const game of ['mystery', 'rare', 'lion']) {
        if (economy[game]?.played > (stats[game]?.rounds || 0)) stats[game] = { rounds: economy[game].played };
    }
    const total = played + Object.values(stats).reduce((n, game) => n + game.rounds, 0);
    if (total >= 3) return false;
    const shared = await OwnRound.find({ 'players.user': u }, '_id').limit(3 - total).session(session).lean();
    return total + shared.length < 3;
}

async function offer(user) {
    if (!original(user, user.signupMethod, user.firstProviderId) || !await fewerThanThree(user)) return null;
    return user.signupMethod;
}

// The source comes only from the session present during password login. OAuth must prove the exact same id again.
async function connect(actor, provider, id, attach) {
    const proof = actor?.connect;
    if (!proof?.from || !Number.isFinite(proof.until) || proof.provider !== provider || proof.until <= Date.now() || proof.from === actor.id) return false;
    return require('./rewards').carryProgress(actor.id, async (target, session) => {
        const linked = target.authProviders.find(p => p.provider === provider);
        if (linked) return linked.providerUserId === id;
        const source = await User.findById(proof.from).select('+password').session(session);
        if (!source || !original(source, provider, id) || !await fewerThanThree(source, session)) return false;
        const movedTo = target._id;
        const hidden = await User.updateOne({ _id: source._id }, {
            // Preserve the chosen name and release its unique index entry. A colon cannot be typed as a username.
            $set: { movedTo, movedName: source.username, username: 'moved:' + source._id, movedSignIns: source.authProviders },
            $unset: { authProviders: 1 }
        }, { session });
        if (!hidden.modifiedCount) return false;
        const rows = [
            [Finish, 'userId'], [Extreme, 'u'], [Ton, 'u'], [Member, 'user'],
            [Comment, 'authorId'], [Chat, 'authorId'], [Notice, 'from']
        ];
        for (const [model, field] of rows) {
            await model.updateMany({ [field]: source._id }, { $set: { movedTo } }, { session });
        }
        await OwnRound.updateMany({ 'players.user': source._id }, { $set: { 'players.$[player].moved': true } },
            { session, arrayFilters: [{ 'player.user': source._id }] });
        attach(target);
        return source;
    });
}

module.exports = { connect, offer, original, fewerThanThree };
