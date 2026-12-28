'use strict';

const crypto = require('node:crypto');
const { setTimeout: pause } = require('node:timers/promises');
const { weekOf, weekStart, weekEnd } = require('../astro/src/lib/week.mjs');
const { publicName } = require('./moderation');
const { buildUnsubscribeUrl, emailConfigured, escapeHtml, sendEmail } = require('./email');
const User = require('./models/User');
const Reward = require('./models/RewardClaim');
const Mail = require('./models/SundayMail');
const Settings = require('./models/SiteSetting');
const sunday = require('../data/sunday-mail.json');

const DAY = 86400000;
const origin = 'https://animalbattlestats.com';
const play = origin + '/extreme-diff?utm_source=email&utm_medium=sunday&utm_campaign=place';
const rounds = ['extreme_diff', 'extreme_round', 'mystery_fighter', 'rare_spawn', 'animal_bracket', 'beat_list', 'lion'];

function ordinal(n) {
    const ending = n % 100;
    return n.toLocaleString('en-US') + (ending >= 11 && ending <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] || 'th'));
}

function name(player) {
    // Apply the board's moderation rules even if the winner is also the recipient.
    return publicName(!player.displayName || player.mutedUntil > new Date() ? { ...player, requiresUsernameChange: true } : player);
}

function buildMail(board, index, user) {
    const winner = board[0];
    const xp = board[index].xp;
    const above = board[index - 1];
    const place = ordinal(index + 1);
    const subject = index === 0 ? 'You won this week' : 'You came ' + place + ' this week';
    const lines = [
        place + ' of ' + board.length.toLocaleString('en-US') + ' with ' + xp + ' XP.',
        name(winner) + ' won with ' + winner.xp + ' XP.'
    ];
    if (above) lines.push((above.xp - xp + 1) + " XP more and you'd have passed " + name(above) + '.');
    else if (board.length === 1) lines.push('You were the only player.');
    else if (xp === board[1].xp) lines.push('You tied on XP and placed first.');
    else lines.push('You finished ' + (xp - board[1].xp) + ' XP ahead.');
    lines.push('The new week has started. Everybody is at zero.');
    const stop = buildUnsubscribeUrl(origin, user, 'sundayPlace');
    const all = buildUnsubscribeUrl(origin, user, 'all');
    const why = 'You asked Animal Battle Stats to email your place every Sunday.';
    const button = "Play today's fights";
    const text = [...lines, button + ' ' + play, '', why, 'Stop Sunday emails ' + stop, 'Stop all notification emails ' + all].join('\n');
    const html = `<!doctype html><html lang="en"><head><meta name="color-scheme" content="dark"></head>
<body style="background:#202124;color:#fff;font:16px/1.5 Arial,sans-serif;padding:20px">
<strong style="color:#ffcf55">Animal Battle Stats</strong>
${lines.map(line => '<p>' + escapeHtml(line) + '</p>').join('')}
<a style="display:inline-block;background:#ffcf55;color:#202124;padding:12px 18px;font-weight:bold" href="${escapeHtml(play)}">${button}</a>
<p style="font-size:14px">${why}<br><a style="color:#ffcf55" href="${escapeHtml(stop)}">Stop Sunday emails</a><br>
<a style="color:#ffcf55" href="${escapeHtml(all)}">Stop all notification emails</a></p></body></html>`;
    return { subject, text, html, headers: { 'List-Unsubscribe': '<' + stop + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
}

function eligible(user) {
    const prefs = user?.emailNotifications;
    return Boolean(user?.emailVerified === true && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email) &&
        !/\.invalid\.*$/i.test(user.email) && prefs?.enabled === true && prefs.sundayPlace === true && !prefs.unsubscribedAt);
}

function closedWeek(now) {
    const n = weekOf(now) - 1;
    if (n < 1 || now - weekEnd(n) >= 30 * 3600000) return 0;
    const day = new Date(now).toLocaleDateString('en-US', { timeZone: 'America/Chicago', weekday: 'short' });
    return day === 'Sun' || day === 'Mon' ? n : 0;
}

async function standings(n) {
    // Each account contributes exactly one score, including players already in the next week.
    const board = await User.aggregate([
        { $match: { $or: [{ 'week.n': n }, { 'previousWeek.n': n }] } },
        { $project: { score: { $cond: [{ $eq: ['$week.n', n] }, '$week', '$previousWeek'] },
            username: 1, displayName: 1, requiresUsernameChange: 1, profileAnimal: 1, mutedUntil: 1,
            emailVerified: 1, emailNotifications: 1, email: 1 } },
        { $match: { 'score.xp': { $gt: 0 } } },
        { $sort: { 'score.xp': -1, 'score.at': 1, _id: 1 } }
    ]);
    for (const player of board) player.xp = player.score.xp;
    return board;
}

async function pending(board, n) {
    const ids = board.filter(eligible).map(row => row._id);
    if (!ids.length) return [];
    const played = new Set((await Reward.distinct('userId', {
        userId: { $in: ids }, appliedAt: { $gte: new Date(weekStart(n)), $lt: new Date(weekEnd(n)) },
        action: { $in: rounds }, xpAwarded: { $gt: 0 }
    })).map(String));
    const prior = new Map((await Mail.find({ week: n }).lean()).map(row => [String(row.userId), row]));
    return board.flatMap((user, index) => {
        const id = String(user._id);
        const row = prior.get(id);
        if (!played.has(id) || (row && !(row.state === 'failed' && row.attempts === 1))) return [];
        return [{ index, userId: user._id, week: n, _id: n + ':' + id, retry: Boolean(row) }];
    });
}

// Charge attempts (including retries) to a rolling window. The shared write serializes
// competing transactions. A crash after a claim never authorizes a second delivery.
function recentAttempts(times, now) {
    return times.filter(at => at > now - DAY);
}

async function claim(item, now) {
    return Mail.db.transaction(async session => {
        const { _id, week, userId, retry } = item;
        const prior = await Mail.findById(_id).session(session).lean();
        if (retry ? prior?.state !== 'failed' || prior.attempts !== 1 : prior) return null;
        const user = await User.findById(userId).select('email emailVerified emailNotifications').session(session).lean();
        if (!eligible(user)) return null;
        const budget = await Settings.findById('sunday-mail').session(session).lean();
        const times = recentAttempts(budget?.value || [], now);
        if (times.length >= 90) return 'full';
        await Settings.updateOne({ _id: 'sunday-mail' }, { $set: { value: [...times, now] } }, { session });
        if (retry) await Mail.updateOne({ _id }, { $set: { state: 'claimed', attempts: 2 } }, { session });
        else await Mail.create([{ _id, week, userId, attempts: 1, claimedAt: new Date(now), state: 'claimed' }], { session });
        return user;
    });
}

const database = {
    standings, pending, claim,
    async prepare() {
        await Mail.init();
        await Settings.updateOne({ _id: 'sunday-mail' }, { $setOnInsert: { value: [] } }, { upsert: true });
    },
    async finish(item, state) {
        await Mail.updateOne({ _id: item._id, state: 'claimed' }, { $set: { state } });
    }
};

async function run({ db = database, clock = Date.now, wait = pause, send = sendEmail } = {}) {
    const n = closedWeek(clock());
    const board = n ? await db.standings(n) : [];
    const items = n ? await db.pending(board, n) : [];
    if (!sunday.on) return { off: true, would: items.length };
    if (items.length && send === sendEmail && !emailConfigured()) throw new Error('Mail unavailable');
    if (items.length) await db.prepare();
    let sent = 0, attempted = 0;
    for (const item of items) {
        if (attempted === 40) break;
        if (attempted) await wait(600);
        if (closedWeek(clock()) !== n) break;
        const user = await db.claim(item, clock());
        if (user === 'full') break;
        if (!user) continue;
        const message = buildMail(board, item.index, user);
        attempted++;
        let state = 'failed';
        try {
            const result = await send({ ...message, to: user.email, idempotencyKey: 'place-' + item._id });
            if (result.queued) { state = 'sent'; sent++; }
        } catch { /* Only a recorded failure is eligible for a retry on another run. */ }
        await db.finish(item, state);
    }
    return { sent, left: n ? (await db.pending(board, n)).length : 0 };
}

function authorized(header, secret, search, seconds = Math.floor(Date.now() / 1000)) {
    const match = /^(\d{10})\.([a-f0-9]{64})$/.exec(header || '');
    if (!match || !secret || secret.length < 32 || Math.abs(seconds - Number(match[1])) > 300) return false;
    const expected = crypto.createHmac('sha256', secret).update('abs-sunday-mail:' + search + ':' + match[1]).digest();
    return crypto.timingSafeEqual(expected, Buffer.from(match[2], 'hex'));
}

async function route(req, res, secret, search) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST' || (search && search !== 'test=1') || !authorized(req.headers['x-abs-mail'], secret, search)) {
        res.statusCode = 404;
        return res.end();
    }
    try {
        if (search) {
            const sample = [120, 100, 87, 50].map((xp, i) => ({ xp, displayName: ['TestFinch', 'TestElk', 'TestCrow', 'TestFox'][i] }));
            const { subject, text } = buildMail(sample, 3, { _id: 'preview' });
            return res.json({ subject, text });
        }
        await require('./mongodb').connectToDatabase();
        return res.json(await run());
    } catch {
        return res.status(503).json({ error: 'Mail unavailable' });
    }
}

module.exports = { route, run, authorized, buildMail, closedWeek, eligible, pending, rounds };
