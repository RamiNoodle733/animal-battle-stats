'use strict';

const User = require('./models/User');
const Round = require('./models/GameRound');
const Extreme = require('./models/ExtremeRound');
const OwnRound = require('./models/OwnRound');
const { addGames } = require('./game-record.mjs');
const { cardGames } = require('./daily-run.mjs');
const CONNECT_MS = 10 * 60 * 1000;

function original(user, provider, id) {
    return Boolean(id && !user.password && !user.passwordChangedAt && user.signupMethod === provider &&
        user.firstProviderId === id && user.authProviders?.some(p => p.provider === provider && p.providerUserId === id));
}

// Paid daily games also have replay rows. Use the same deduplication as the lifetime record.
async function fewerThanThree(user, session = null) {
    const economy = user.economy || {};
    // Card fights have no GameRound or ExtremeRound mirror.
    const cards = cardGames.reduce((sum, code) => sum + (economy[code]?.played || 0), 0);
    const daily = economy.extreme?.played || 0;
    const extra = economy.rounds?.played || 0;
    const recorded = ['mystery', 'rare', 'lion'].reduce((n, game) => n + (economy[game]?.played || 0), 0);
    if (cards + daily + extra + recorded + (economy.ton?.runs || 0) >= 3) return false;
    const u = user._id;
    const extreme = await Extreme.find({ u }, 'slot').limit(3).session(session).lean();
    const days = extreme.filter(row => row.slot === 0).length;
    const played = cards + Math.max(days, daily) + Math.max(extreme.length - days, extra);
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
    const now = Date.now();
    if (!proof?.from || !Number.isFinite(proof.until) || proof.provider !== provider || proof.until <= now || proof.from === actor.id) return false;
    // Sessions use whole seconds. The source session predates the password login that issued this proof.
    if (Math.floor((proof.until - CONNECT_MS) / 1000) === Math.floor(now / 1000)) {
        await require('node:timers/promises').setTimeout(1001 - now % 1000);
    }
    return require('./rewards').carryProgress(actor.id, async (target, session) => {
        const linked = target.authProviders.find(p => p.provider === provider);
        if (linked) return linked.providerUserId === id;
        const source = await User.findById(proof.from).select('+password').session(session);
        if (!source || !original(source, provider, id) || !await fewerThanThree(source, session)) return false;
        const moved = await User.updateOne({ _id: source._id, movedTo: { $exists: false } }, {
            $set: { movedTo: target._id, passwordChangedAt: new Date(), xp: 0, lifetimeXp: 0, level: 1, battlePoints: 0 },
            $unset: { prestige: 1, prestigeFrom: 1, prestigeAt: 1, authProviders: 1, week: 1, previousWeek: 1 }
        }, { session, timestamps: false });
        if (!moved.modifiedCount) return false;
        attach(target);
        return source;
    });
}

module.exports = { CONNECT_MS, connect, offer, original, fewerThanThree };
