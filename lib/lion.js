'use strict';

// A finished party of Don't Wake the Lion on the server. The room (edge/party-room.mjs) ran the game and judged every animal. At the end it
// signs what somebody did and their phone brings it here, so nobody can make a game up. lib/rewards.js pays for it.

const crypto = require('node:crypto');

const { KEPT_DAYS } = require('./lion-pay.mjs');

const hmac = (key, text) => crypto.createHmac('sha256', key).update(text).digest();

// { party, game, id, named, points, place, of, at }, or null when no room of ours wrote this.
function readGame(token, secret, now = Date.now()) {
    if (!secret || typeof token !== 'string' || token.length > 600) return null;
    const [body, signature, more] = token.split('.');
    if (!body || !signature || more !== undefined) return null;
    const right = hmac(hmac(secret, 'dont-wake-the-lion'), body);
    const theirs = Buffer.from(signature, 'base64url');
    if (theirs.length !== right.length || !crypto.timingSafeEqual(theirs, right)) return null;
    let game;
    try { game = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
    const age = now - game.at * 1000;
    if (!(age > -60000 && age < KEPT_DAYS * 86400000) || !(game.of > 1)) return null;
    return game;
}

module.exports = { readGame };
