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
    // A public game list only needs the signed viewer ID. Even an account can share the cached read.
    if (file === 'comments.js' && req.method === 'GET' && (req.query.topic !== undefined || req.query.from === 'ja')) return;
    if (!['auth.js', 'votes.js', 'battles.js', 'chat.js', 'community.js', 'rankings.js', 'comments.js'].includes(file)
        || req.method === 'OPTIONS'
        || file === 'auth.js' && /^(providers|logout|unsubscribe|extreme-review|[a-z]+-start)$/.test(req.query.action)
        || file === 'rankings.js' && req.method === 'POST' && req.query.action === 'fight'
        || file === 'community.js' && req.query.action !== 'ton') return;
    const { getAuthUser, fromClock } = require('../lib/auth');
    const actor = getAuthUser(req);
    if (!actor) return;
    await require('../lib/mongodb').connectToDatabase();
    const User = require('../lib/models/User');
    const sent = req.headers['x-clock'];
    const action = req.query.action;
    // A transaction or password check has to read again. Keep the shorter
    // clock query there, and never give a handler a partial document.
    const clockOnly = /^(rare|daily-games|mystery|ton|ton-extra|lion|bracket|beat|password|delete-account)$/.test(action)
        || (action === 'world' || action === 'profile') && req.method === 'GET'
        || file === 'rankings.js' || file === 'community.js';
    const fields = clockOnly ? 'gameDay starts.day economy.today.day createdAt signupDay +dareClock'
        : action === 'game-record' ? '+dareClock +recordBests'
        : req.method === 'GET' && (action === 'rivals' || action === 'user') ? '+dareClock +rivals' : '+dareClock';
    const user = await (sent !== undefined && String(offsetOf(sent)) === sent
        ? User.findOneAndUpdate({ _id: actor.id }, { $max: { gameDay: dayNumber() } }, { returnDocument: 'after', timestamps: false })
        : User.findById(actor.id))
        .select(fields).lean();
    // Only an account that has shared a dare needs a clock while it is away.
    if (user?.dareClock && sent !== undefined && String(offsetOf(sent)) === sent) {
        const { offset, zone } = clocks.getStore();
        if (offset !== user.dareClock.offset || (zone && zone !== user.dareClock.zone))
            await User.updateOne({ _id: actor.id }, { $set: { dareClock: savedClock(req.headers) } }, { timestamps: false });
    }
    let raced = false;
    // Redirects from sign-in providers lack custom headers. Pin the signup
    // date on the first clocked request back from the player's browser.
    if (user && user.signupDay == null && req.headers['x-clock'] !== undefined &&
        +user.createdAt >= require('../lib/allowance.mjs').LOCAL_TRIALS) {
        const signupDay = calendarDay(+user.createdAt);
        const saved = await User.updateOne({ _id: actor.id, signupDay: null },
            { $set: { signupDay } }, { timestamps: false });
        // Another device may have won the race. Let the handler read its value.
        if (saved?.matchedCount) user.signupDay = signupDay;
        else raced = true;
    }
    if (user) clocks.getStore().floor = Math.max(user.gameDay ?? -Infinity, user.starts?.day ?? -Infinity,
        (user.economy?.today?.day ?? -Infinity) - FIRST_DAY);
    if (!raced && !clockOnly) {
        if (user) delete user.dareClock;
        fromClock(req, actor.id, user);
    }
}

const withClock = (headers, work) => clocks.run(playerClock(headers), work);
module.exports = { withClock, accountDay, savedClock };
