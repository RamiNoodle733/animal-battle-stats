'use strict';

const { createHash, createHmac, timingSafeEqual, randomInt, randomUUID } = require('node:crypto');
const User = require('./models/User');
const { DARE, FRIENDS, accessDay } = require('./allowance.mjs');
const { DAY, dayNumber, zoneOffset } = require('./game-day.mjs');
const { withClock, savedClock } = require('../server/player-clock');
const { state } = require('./round-access');
const { clientAddress, consumeRateLimit } = require('./distributed-rate-limit');
const { fightAll, loadFighters } = require('./extreme');
const { deal, dealExtra, EXTRAS, secretOn } = require('../astro/src/lib/extreme-diff.mjs');
const { setFrom, dealSet } = require('../astro/src/lib/extreme-sets.mjs');
const pools = require('../data/extreme-diff-fighters.json');
const news = require('./news');
const { SITE_ORIGIN } = require('./search-contracts');

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const codeOf = () => Array.from({ length: 10 }, () => letters[randomInt(letters.length)]).join('');
const mark = (id, who) => createHash('sha256').update('dare:' + id + ':' + who).digest('hex');

function browser(req, res) {
    const old = /(?:^|;\s*)absDare=([a-f0-9-]{36})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
    if (old) return old;
    const id = randomUUID();
    res.setHeader('Set-Cookie', 'absDare=' + id + '; Path=/api; HttpOnly; Secure; SameSite=Strict');
    return id;
}

// Keep the exact challenge, including the original date for a set whose order depends on it.
function match({ round, animal, day, set }) {
    const dated = Number.isInteger(day) && day >= 0 && day < 100000;
    if (round === undefined) return dated && !animal && !set && { key: 'd:' + day, fights: () => deal(day, pools) };
    if (!Number.isInteger(round) || round < 0 || round >= EXTRAS) return;
    if (set !== undefined) {
        const theme = dated && !animal && typeof set === 'string' && setFrom(set);
        if (!theme || set !== theme.theme) return;
        return { key: [set, day, round].join(':'), fights: () => dealSet(theme, round, {
            secret: secretOn(day, pools), ordinary: dealExtra(round, pools)
        }) };
    }
    if (animal !== undefined && !pools.land.includes(animal)) return;
    return { key: String(round) + (animal ? '-' + animal : ''), fights: () => dealExtra(round, pools, animal) };
}

async function codeFor(user) {
    if (user.dareCode) return user.dareCode;
    for (let attempt = 0; attempt < 4; attempt++) {
        try {
            const code = codeOf();
            const saved = await User.updateOne({ _id: user._id, dareCode: { $exists: false } },
                { $set: { dareCode: code } }, { timestamps: false });
            if (saved.matchedCount) return code;
            return (await User.findById(user._id).select('+dareCode').lean())?.dareCode;
        } catch (error) { if (error.code !== 11000) throw error; }
    }
}

async function invite(id, body, session, headers, now) {
    const link = match(body);
    if (!id || !link) return;
    const user = await User.findById(id).select('createdAt signupDay gameDay starts vip dare +dareCode').lean();
    if (!user || state(user, now).left !== 0) return;
    const day = accessDay(user, now);
    if (user.dare?.day === day && user.dare.friends >= FRIENDS) return;
    if (body.day !== undefined && body.day !== day) return;
    if (body.round !== undefined) {
        const prefix = (body.set ? 'theme-' : 'extra-') + body.round + '-';
        if (!user.starts.starts.some(key => key.startsWith(prefix) && user.starts.animals?.[key] === body.animal)) return;
    }
    const code = await codeFor(user);
    if (!code) return;
    await User.updateOne({ _id: id }, {
        $set: { dareClock: savedClock(headers) }, $addToSet: { dareRounds: link.key, dareMarks: mark(id, session) }
    }, { timestamps: false });
    return code;
}

async function finish(body, actor, session, address, now) {
    const { code, picks } = body;
    if (typeof code !== 'string' || !/^[a-zA-Z0-9]{10}$/.test(code) || !Array.isArray(picks) ||
        picks.length !== 7 || picks.filter(Boolean).length < 5) return;
    const link = match(body);
    if (!link) return;
    const user = await User.findOne({ dareCode: code, dareRounds: link.key })
        .select('createdAt signupDay gameDay starts vip dare +dareClock +dareMarks').lean();
    if (!user || String(user._id) === String(actor)) return;

    // A friend's headers must never advance the owner's date. A stored zone follows DST.
    const { offset = 0, zone } = user.dareClock || {};
    const day = withClock({ 'x-clock': String(zoneOffset(zone)?.(now) ?? offset), 'x-zone': zone }, () =>
        state(user, now).left === null ? null : accessDay(user, now));
    if (day === null || (user.dare?.day === day && user.dare.friends >= FRIENDS)) return;
    // The browser that sent the dare never counts. A friend counts once a day and once for the same
    // round, so two friends can dare each other every day.
    const marks = [session, actor && 'account:' + actor].filter(Boolean)
        .flatMap(who => ['day:' + day, link.key].map(part => mark(user._id, who + ':' + part)));
    const taken = [mark(user._id, session), ...marks];
    if (taken.some(key => user.dareMarks?.includes(key))) return;
    // Ordinary extra invites carry only a seed. An arbitrary day in a reply
    // must not unlock answers that have not arrived yet.
    const played = body.round !== undefined && !body.set ? dayNumber(now) : body.day;
    const result = fightAll(link.fights(), picks, await loadFighters(), played);
    if (!result) return;
    // One fixed window for a connection, independent of either player's headers. The bucket expires in two days.
    const network = await consumeRateLimit({ scope: 'dare-net', identity: address, max: 5, windowMs: DAY, now: new Date(now) });
    if (!network.allowed) return;

    // Both concurrent requests may have seen zero. Check the cap, duplicate marks and day again
    // in the write, and increment the value Mongo actually found, never the one we read earlier.
    const saved = await User.findOneAndUpdate({
        _id: user._id, dareCode: code, dareMarks: { $nin: taken },
        $or: [{ 'dare.day': { $exists: false } }, { 'dare.day': { $lt: day } },
            { 'dare.day': day, 'dare.friends': { $lt: FRIENDS } }]
    }, [{ $set: {
        gameDay: { $max: ['$gameDay', day] },
        dare: { day, score: result.score, friends: { $cond: [
            { $eq: ['$dare.day', day] }, { $add: ['$dare.friends', 1] }, 1
        ] } },
        dareMarks: { $slice: [{ $concatArrays: [{ $ifNull: ['$dareMarks', []] }, marks] }, -40] }
    } }], { returnDocument: 'after', updatePipeline: true, timestamps: false }).select('dare').lean();
    if (!saved) return;
    await news.tell('dare', { to: user._id, ...saved.dare, now });
    if (saved.dare.friends === 1) await fetch(new URL('/api/tally', process.env.SITE_ORIGIN || SITE_ORIGIN), {
        method: 'POST', body: 'dare_rounds', signal: AbortSignal.timeout(2000)
    }).catch(() => {});
}

// Old daily dares only. Exchange a registered invitation for a day-only
// receipt. It cannot name a player, submit a result or grant a start.
async function replay({ day, code, receipt }) {
    if (!Number.isInteger(day) || day < 0 || day >= dayNumber() || day >= 100000 || !process.env.JWT_SECRET) return;
    const key = createHmac('sha256', process.env.JWT_SECRET).update('abs:dare-replay:v1').digest();
    const tag = createHmac('sha256', key).update('d:' + day).digest('base64url');
    if (receipt !== undefined) {
        if (code !== undefined || typeof receipt !== 'string' || !/^[\w-]{43}$/.test(receipt)
            || !timingSafeEqual(Buffer.from(tag), Buffer.from(receipt))) return;
    } else if (typeof code !== 'string' || !/^[a-zA-Z0-9]{10}$/.test(code)
        || !await User.exists({ dareCode: code, dareRounds: 'd:' + day })) return;
    return tag;
}

async function handleDare(req, res, actor) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (!DARE || req.method !== 'POST') return res.status(405).json({ success: false });
    const body = req.body || {};
    let code;
    try {
        if (body.replay === true) {
            const receipt = await replay(body);
            return res.status(200).json({ success: true, data: receipt ? { receipt } : {} });
        } else if (body.seen) {
            if (actor && Number.isInteger(body.day) && Number.isInteger(body.friends))
                await news.seenDare(actor, body.day, body.friends);
        } else {
            const session = browser(req, res);
            if (body.invite) code = await invite(actor, body, session, req.headers, Date.now());
            else await finish(body, actor, session, clientAddress(req), Date.now());
        }
    } catch { /* Challenges never interrupt a score, even when the database is unavailable. */ }
    // Same answer for every finish, including unknown codes and refusals.
    return res.status(200).json({ success: true, data: code ? { code } : {} });
}

module.exports = { handleDare };
