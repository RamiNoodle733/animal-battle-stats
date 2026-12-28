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
    return at && at(Date.now()) === offset ? { offset, at } : { offset };
}

// Keep an account's furthest date across devices. $max also serializes
// concurrent first requests from two clocks. Never change activity timestamps.
async function accountDay(req, file) {
    if (!['auth.js', 'votes.js', 'battles.js', 'chat.js', 'community.js', 'rankings.js', 'comments.js'].includes(file)
        || req.method === 'OPTIONS'
        || file === 'auth.js' && /^(providers|logout|unsubscribe|verify-email|[a-z]+-(start|callback))$/.test(req.query.action)
        || file === 'rankings.js' && req.method === 'POST' && req.query.action === 'fight'
        || file === 'community.js' && req.query.action !== 'ton') return;
    const actor = require('../lib/auth').getAuthUser(req);
    if (!actor) return;
    await require('../lib/mongodb').connectToDatabase();
    const user = await require('../lib/models/User').findOneAndUpdate({ _id: actor.id },
        { $max: { gameDay: dayNumber() } }, { new: true, timestamps: false })
        .select('gameDay starts.day economy.today.day createdAt signupDay').lean();
    // Redirects from sign-in providers lack custom headers. Pin the signup
    // date on the first clocked request back from the player's browser.
    if (user && user.signupDay == null && req.headers['x-clock'] !== undefined &&
        +user.createdAt >= require('../lib/allowance.mjs').LOCAL_TRIALS) {
        await require('../lib/models/User').updateOne({ _id: actor.id, signupDay: null },
            { $set: { signupDay: calendarDay(+user.createdAt) } }, { timestamps: false });
    }
    if (user) clocks.getStore().floor = Math.max(user.gameDay, user.starts?.day ?? -Infinity,
        (user.economy?.today?.day ?? -Infinity) - FIRST_DAY);
}

const withClock = (headers, work) => clocks.run(playerClock(headers), work);
module.exports = { withClock, accountDay };
