'use strict';

const Run = require('./models/TonRun');
const { publicName } = require('./moderation');
const { normalizeEconomy, dayIndex } = require('./economy');
const extreme = require('./extreme');
const { dayNumber } = extreme;
const { latestDay } = require('./game-day.mjs');
const { EXTRA, KEPT_DAYS, nextStreak } = require('./extreme-pay.mjs');
const { addRecord, isCode, LIMIT, payFor, rules, TON, wasteOf } = require('../astro/src/lib/one-ton.mjs');

// Older challenge links carry a number. Keep a distinct private slot for that
// line, never a daily slot. Uppercase cannot collide with a shared extra code.
function archiveSlot(day) {
    const letters = 'BCDFGHJKMNPQRSTVWXZ';
    return 'D' + Array.from({ length: 4 }, (_, i) => letters[Math.floor(day / letters.length ** i) % letters.length]).join('');
}

// Reject a mixed envelope before dealing. Only an explicit stop can finish a playable line early.
function checked(action, body, today, game, windowDays = 8, latest = today) {
    const extra = action === 'ton-extra';
    const archive = extra && body?.friendDay !== undefined;
    const fields = [archive ? 'friendDay' : extra ? 'code' : 'day', 'picks', 'stopped'];
    if (extra && !archive && body?.start !== undefined) {
        if (typeof body.start !== 'string' || !/^ton-\d{1,5}-[a-f0-9]{24}$/.test(body.start)) throw new Error('Invalid run start.');
        fields.push('start');
    }
    if ((!extra && action !== 'ton') || !body || Object.keys(body).some(k => !fields.includes(k))) throw new Error('Send only the run and its animals.');
    const { day, code, friendDay, picks, stopped = false } = body;
    if (archive) {
        if (!Number.isSafeInteger(friendDay) || friendDay < 0 || (friendDay === today || friendDay > latest)) throw new Error('Only past challenges can be saved here.');
    } else if (extra ? !isCode(code) : !Number.isSafeInteger(day) || day < 0 || day > today || day <= today - windowDays) {
        throw new Error(extra ? 'Invalid extra run code.' : 'That day is outside the saving window.');
    }
    if (typeof stopped !== 'boolean') throw new Error('Invalid stop.');
    const run = game.replay(archive ? friendDay : extra ? code : day, picks, stopped);
    if (!run.over || !run.picks.length) throw new Error('Finish the run first.');
    return { run, d: extra ? today : day, r: archive ? archiveSlot(friendDay) : extra ? code : null, pay: extra ? null : payFor(run) };
}

function dayResult({ run, d, pay }, game, land) {
    return { day: d, picks: run.picks, stopped: run.over === 'stop', finished: true, run, pay, waste: wasteOf(run, game, land) };
}

// The same replay for a device import and a single finish. Ignore duplicate days and bad answers individually.
async function checkDays(sent, now) {
    const { land } = await extreme.loadFighters();
    const game = rules(land);
    const days = new Map();
    for (const body of sent) {
        try {
            const row = checked('ton', body, dayNumber(now), game, KEPT_DAYS);
            if (!days.has(row.d)) days.set(row.d, dayResult(row, game, land));
        } catch { /* another day can still be kept */ }
    }
    return [...days.values()].sort((a, b) => a.day - b.day);
}

// Slot zero is the daily table. A run too short for points still belongs in personal records.
async function keepDays(u, eco, games, now, session) {
    const kept = [];
    for (const game of games) {
        const { day: d, run, waste, stopped } = game;
        const _id = [u, d, 'day'].join(':');
        if (await Run.findById(_id).session(session).lean()) continue;
        const { picks: p, n, left } = run;
        try {
            await Run.create([{ _id, u, d, r: null, p, n, left, at: new Date(now), slot: 0 }], { session });
        } catch (error) {
            if (error.code === 11000) error.recordRace = true;
            throw error;
        }
        const ton = eco.ton ||= { days: [], last: null };
        Object.assign(ton, addRecord(ton, run, waste));
        if (!ton.game || d > ton.game.day) ton.game = { day: d, picks: p, stopped };
        kept.push(game);
    }
    return kept;
}

function addDays(ton, games) {
    return games.map(({ day, run, pay }) => {
        const { streak, shield } = nextStreak(ton, day);
        if (ton.last === null || day > ton.last) Object.assign(ton, { last: day, streak, shield });
        ton.bestStreak = Math.max(ton.bestStreak || 0, streak);
        ton.days.push([day, run.n]);
        return { day, streak, lines: [{ key: 'finish', ...pay }] };
    });
}

// Both games use the first five starts in the same ledger. Reusing a start with a different code cannot pay twice.
function payable(ton, starts, start, picks, today) {
    if (!start || picks.length < 3) return false;
    const eligible = [starts, starts?.previous].find(row => row && row.day >= today - 1 && row.day <= today &&
        row.starts.slice(0, EXTRA.most).includes(start) && row.answers?.[start] === picks[0]);
    if (!eligible) return false;
    const paid = (ton.paid || []).filter(row => row.day >= today - 1);
    if (paid.some(row => row.start === start)) return false;
    ton.paid = [...paid, { day: eligible.day, start }];
    return true;
}

module.exports = ({ RewardError, inUserTransaction, claimGames, buildRewardClaimKey, recordClaims, applyGrant, saveEconomy, payload }) =>
    async function save(u, action, body, now = Date.now()) {
        const { land } = await extreme.loadFighters();
        const game = rules(land);
        let verified;
        try { verified = checked(action, body, dayNumber(now), game, 8, latestDay(now)); }
        catch (error) { throw new RewardError(400, error.message); }
        if (action === 'ton') {
            const result = await claimGames(u, { ton: [dayResult(verified, game, land)] }, now, [], action);
            return { ...result, n: verified.run.n, left: verified.run.left };
        }
        const { run, d, r } = verified;
        const { n, left, picks } = run;
        const waste = wasteOf(run, game, land);
        const _id = [u, d, r || 'day'].join(':');
        await require('./indexes').waitForIndexes(Run, require('./models/RewardClaim'));
        for (let attempt = 0; ; attempt++) {
            try {
                return await inUserTransaction(u, async (user, session) => {
                    const eco = normalizeEconomy(user.economy, dayIndex(now));
                    const prior = await Run.findById(_id).session(session).lean();
                    if (prior) return payload(user, eco, now, { extra: { action, duplicate: true, n: prior.n, left: prior.left } });
                    const slot = r ? 1 + await Run.countDocuments({ u, d, slot: { $gt: 0 } }).session(session) : 0;
                    if (slot > 60) throw new RewardError(429, 'Only 60 extra runs a day are saved.');
                    await Run.create([{ _id, u, d, r, p: picks, n, left, at: new Date(now), slot }], { session });
                    const ton = { ...eco.ton, ...addRecord(eco.ton, run, waste) };
                    let applied;
                    if (payable(ton, user.starts, body.start, picks, d)) {
                        const sourceId = body.start;
                        const claimKey = buildRewardClaimKey(u, action, sourceId);
                        await recordClaims(session, user, [{ claimKey, action, sourceId, coins: EXTRA.coins, xp: EXTRA.xp }], now);
                        applied = applyGrant(user, eco, EXTRA, now);
                    }
                    eco.ton = ton;
                    saveEconomy(user, eco);
                    await user.save({ session, validateModifiedOnly: true });
                    return payload(user, eco, now, { applied, extra: { action, n, left } });
                });
            } catch (error) {
                // A simultaneous save may have claimed this run or this extra slot. Read again.
                if (error.code !== 11000 || attempt >= 3) throw error;
            }
        }
    };

Object.assign(module.exports, { checked, checkDays, keepDays, addDays });

// Equal results keep finish order. A hypothetical entry goes after every exact tie.
function side(me, ahead) {
    const score = ahead ? '$gt' : '$lt';
    const time = ahead ? '$lt' : '$gt';
    const same = { n: me.n, left: me.left };
    return { $or: [
        { n: { [score]: me.n } },
        { n: me.n, left: { [score]: me.left } },
        { ...same, at: { [time]: me.at } },
        { ...same, at: me.at, _id: { [time]: me._id } }
    ] };
}
module.exports.table = async function table(u, { n, left }, now = Date.now()) {
    const today = { d: dayNumber(now), slot: 0 };
    const fields = 'n left at u';
    const own = u && await Run.findOne({ ...today, u }).select(fields).lean();
    const players = await Run.countDocuments(today);
    const valid = (v, max) => typeof v === 'string' && /^\d{1,4}$/.test(v) && Number(v) <= max;
    if (!own && !(valid(n, LIMIT) && valid(left, TON))) return { players, place: null, rows: [] };
    const me = own || { n: Number(n), left: Number(left), at: new Date(now + 1), _id: '' };
    const before = { ...today, ...side(me, true) };
    const neighbor = (where, dir) => Run.findOne(where).select(fields)
        .sort({ n: -dir, left: -dir, at: dir, _id: dir })
        .populate({ path: 'u', model: require('./models/User'), select: 'username displayName requiresUsernameChange profileAnimal vip economy.extreme.sets' }).lean();
    const [count, previous, next] = await Promise.all([
        Run.countDocuments(before), neighbor(before, -1), neighbor({ ...today, ...side(me, false) }, 1)
    ]);
    const rows = [previous, me, next].flatMap((row, i) => !row || (i !== 1 && !row.u) ? [] : [{
        rank: count + i, n: row.n, left: row.left, you: i === 1, username: i === 1 ? null : publicName(row.u),
        ...(i !== 1 && require('./player-profile').publicSigns(row.u))
    }]);
    return { players: players + (own ? 0 : 1), place: count + 1, rows };
};
