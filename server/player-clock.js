'use strict';
const { AsyncLocalStorage } = require('node:async_hooks');
const { setClock, calendarDay, offsetOf, zoneOffset, dayNumber, FIRST_DAY } = require('../lib/game-day.mjs');
const clocks = new AsyncLocalStorage();
setClock(() => clocks.getStore());

// The offset is authoritative. A matching zone also gives the offset at a
// different midnight on days the clocks change. Old clients have neither.
function playerClock(headers) {
    const offset = offsetOf(headers['x-clock']);
    const at = String(offset) === headers['x-clock'] && zoneOffset(headers['x-zone']);
    return at && at(Date.now()) === offset ? { offset, at, zone: headers['x-zone'] } : { offset };
}

function savedClock(headers) {
    const { offset, zone } = playerClock(headers);
    return zone ? { offset, zone } : { offset };
}

// Keep an account's furthest date across devices. $max also serializes
// concurrent first requests from two clocks. Never change activity timestamps.
// Without a clock (an old page, a sign-in callback) UTC may be a day ahead of the
// player: such a request reads the furthest date and never moves it.
async function accountDay(req, file) {
    if (!['auth.js', 'votes.js', 'battles.js', 'chat.js', 'community.js', 'rankings.js', 'comments.js'].includes(file)
        || req.method === 'OPTIONS'
        || file === 'auth.js' && /^(providers|logout|unsubscribe|extreme-review|[a-z]+-start)$/.test(req.query.action)
        || file === 'rankings.js' && req.method === 'POST' && req.query.action === 'fight'
        || file === 'community.js' && req.query.action !== 'ton') return;
    const actor = require('../lib/auth').getAuthUser(req);
    if (!actor) return;
    await require('../lib/mongodb').connectToDatabase();
    const User = require('../lib/models/User');
    const sent = req.headers['x-clock'];
    const user = await (sent !== undefined && String(offsetOf(sent)) === sent
        ? User.findOneAndUpdate({ _id: actor.id }, { $max: { gameDay: dayNumber() } }, { returnDocument: 'after', timestamps: false })
        : User.findById(actor.id))
        .select('gameDay starts.day economy.today.day createdAt signupDay +dareClock').lean();
    // Only an account that has shared a dare needs a clock while it is away.
    if (user?.dareClock && sent !== undefined && String(offsetOf(sent)) === sent) {
        const { offset, zone } = clocks.getStore();
        if (offset !== user.dareClock.offset || (zone && zone !== user.dareClock.zone))
            await User.updateOne({ _id: actor.id }, { $set: { dareClock: savedClock(req.headers) } }, { timestamps: false });
    }
    // Redirects from sign-in providers lack custom headers. Pin the signup
    // date on the first clocked request back from the player's browser.
    if (user && user.signupDay == null && req.headers['x-clock'] !== undefined &&
        +user.createdAt >= require('../lib/allowance.mjs').LOCAL_TRIALS) {
        await User.updateOne({ _id: actor.id, signupDay: null },
            { $set: { signupDay: calendarDay(+user.createdAt) } }, { timestamps: false });
    }
    if (user) clocks.getStore().floor = Math.max(user.gameDay ?? -Infinity, user.starts?.day ?? -Infinity,
        (user.economy?.today?.day ?? -Infinity) - FIRST_DAY);
}

const withClock = (headers, work) => clocks.run(playerClock(headers), work);
module.exports = { withClock, accountDay, savedClock };
