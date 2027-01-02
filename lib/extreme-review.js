'use strict';

const User = require('./models/User');
const Round = require('./models/ExtremeRound');
const { verifyToken, signedBefore } = require('./auth');
const { isVip } = require('./vip');
const { allowance } = require('./allowance.mjs');
const { FIRST_DAY } = require('./game-day.mjs');
const { rowKey } = require('./extreme-record.mjs');
const { reallyPlayed, unpackGrades } = require('./extreme-pay.mjs');
const { EXTRAS, MAX_SCORE, ROUNDS } = require('../astro/src/lib/extreme-diff.mjs');

const PAGE = 40;
const fields = { _id: 0, d: 1, r: 1, p: 1, o: 1, g: 1, h: 1, s: 1, animal: 1, at: 1, slot: 1 };
const natural = n => Number.isSafeInteger(n) && n >= 0;
const validRound = (d, r) => natural(d) && (r === null || (Number.isSafeInteger(r) && r < EXTRAS));

// Past-day practice uses negative r (vip-api.js), so its canonical key has two dashes.
function validKey(key) {
    if (typeof key !== 'string' || key.length > 35) return false;
    const match = /^(?:D(\d+)|E(\d+)-(-?\d+))$/.exec(key);
    if (!match) return false;
    const d = Number(match[1] ?? match[2]);
    const r = match[3] === undefined ? null : Number(match[3]);
    return validRound(d, r) && rowKey({ d, r }) === key;
}

// Only server-verified ExtremeRound snapshots. Never rebuild old scores with today's roster.
const slug = value => typeof value === 'string' && /^[a-z0-9_-]{1,100}$/.test(value);
function review({ d, r, p, o, g, h, s, animal }) {
    if (!validRound(d, r) || ![p, o, h].every(a => Array.isArray(a) && a.length === ROUNDS)
        || typeof g !== 'string' || g.length !== ROUNDS || !natural(s) || s > MAX_SCORE
        || !o.every(slug) || !h.every(hp => natural(hp) && hp <= 100)
        || (animal != null && !slug(animal))) return null;
    const grades = unpackGrades(g);
    if (grades.length !== ROUNDS || !reallyPlayed(grades)
        || !p.every((pick, i) => grades[i] === 'none' ? pick === null : slug(pick))) return null;
    return { d, r, p, o, g, h, s, ...(animal && { animal }) };
}

// Reverse readRecord's order. Slot breaks ties within a batch, without handing out document IDs.
const cursorFor = row => [row.d, +row.at, row.slot].join('.');
function before(cursor) {
    if (typeof cursor !== 'string' || !/^\d{1,16}\.\d{1,16}\.\d{1,3}$/.test(cursor)) return null;
    const [d, ms, slot] = cursor.split('.').map(Number);
    const at = new Date(ms);
    if (!natural(d) || !natural(+at) || slot > 300 || cursorFor({ d, at, slot }) !== cursor) return null;
    return { $or: [{ d: { $lt: d } }, { d, at: { $lt: at } }, { d, at, slot: { $lt: slot } }] };
}

async function handleReview(req, res, token) {
    const fail = (status, error) => res.status(status).json({ success: false, error });
    const actor = token && verifyToken(token);
    if (!actor) return fail(401, 'Sign in to see your rounds.');
    const post = req.method === 'POST';
    if (!post && req.method !== 'GET') return fail(405, 'Method not allowed');
    const key = post ? req.body?.key : req.query.key;
    const check = post && req.body?.check !== undefined;
    const cursor = req.query.cursor;
    const filter = cursor === undefined ? {} : before(cursor);
    if (post && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || ''))
        return fail(415, 'Send a JSON review key.');
    if (Object.keys(req.query).some(k => !['action', 'key', 'cursor'].includes(k))
        || (post && (req.query.key !== undefined || key === undefined || Object.keys(req.body).length !== (check ? 2 : 1)))
        || (check && (!Array.isArray(req.body.check) || req.body.check.length !== ROUNDS))
        || (key !== undefined && (!validKey(key) || cursor !== undefined)) || !filter)
        return fail(400, 'Check the round or page.');

    const account = async () => {
        const user = await User.findOne({ _id: actor.id, movedTo: null })
            .select('createdAt signupDay gameDay starts.day economy.today.day vip passwordChangedAt +extremeReviewKey').lean();
        if (!user || (user.passwordChangedAt && signedBefore(token, user.passwordChangedAt))) return null;
        // Use the same saved day floor as server/player-clock, without advancing the account on a review.
        user.gameDay = Math.max(user.gameDay ?? -Infinity, (user.economy?.today?.day ?? -Infinity) - FIRST_DAY);
        const now = Date.now();
        const access = isVip(user, now) ? 'vip' : allowance(user, 0, now, true).days ? 'trial' : 'free';
        return { user, access, freeKey: user.extremeReviewKey ?? null };
    };
    let state = await account();
    if (!state) return fail(401, 'Sign in to see your rounds.');
    let claimed = false;
    const send = (rows, next = null) => res.status(200).json({ success: true, ...(claimed && { claimed }),
        data: { access: state.access, freeKey: state.freeKey, rows, next } });
    const u = state.user._id;
    if (!key && state.access !== 'free') {
        const page = await Round.find({ u, ...filter }, fields).sort({ d: -1, at: -1, slot: -1 }).limit(PAGE + 1).lean();
        const next = page.length > PAGE ? cursorFor(page[PAGE - 1]) : null;
        return send(page.slice(0, PAGE).map(review).filter(Boolean), next);
    }

    const wanted = key ?? state.freeKey;
    if (state.access === 'free' && (!wanted || wanted !== state.freeKey)) {
        if (!post) return send([]);
        if (state.freeKey) return fail(409, 'You already chose your free review.');
    }
    const stored = await Round.findOne({ u, _id: u + ':' + wanted }, fields).lean();
    const row = stored && review(stored);
    if (!row || rowKey(row) !== wanted) return post ? fail(404, 'Saved round not found.') : send([]);

    if (post && state.access === 'free' && !state.freeKey) {
        // Validate the player's own local result without unlocking or returning a saved row.
        // Only the follow-up from a displayed review spends the choice.
        if (check) {
            if (row.p.some((pick, i) => pick !== req.body.check[i])) return fail(400, 'Check your picks.');
            return res.status(200).json({ success: true, ready: true });
        }
        // One compare-and-set. A competing click, password change or upgrade must not overwrite a choice.
        const { user } = state;
        const result = await User.updateOne({
            _id: u, movedTo: null, extremeReviewKey: null, passwordChangedAt: user.passwordChangedAt ?? null,
            'vip.n': user.vip?.n ?? null, 'vip.until': user.vip?.until ?? null
        }, { $set: { extremeReviewKey: wanted } }, { timestamps: false });
        if (result.matchedCount) {
            state.freeKey = wanted;
            claimed = true;
        } else {
            state = await account();
            if (!state) return fail(401, 'Sign in to see your rounds.');
            if (state.access === 'free' && state.freeKey !== wanted)
                return fail(409, state.freeKey ? 'You already chose your free review.' : 'Account changed. Try again.');
        }
    }
    return send([row]);
}

module.exports = { handleReview };
