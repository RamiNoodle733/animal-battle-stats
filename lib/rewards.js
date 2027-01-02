'use strict';

// Every BattlePoint, XP point and pass XP point the site hands out goes through here,
// inside a transaction on the player's save, with a RewardClaim whose unique key
// makes each reward payable once. The numbers and rules live in lib/economy.js.

const mongoose = require('mongoose');
const { isDeepStrictEqual } = require('node:util');
const User = require('./models/User');
const { tell } = require('./news');
const RewardClaim = require('./models/RewardClaim');
const { waitForIndexes, indexUnconfirmed } = require('./indexes');
const SaveBackup = require('./models/SaveBackup');
const { placeOf, canPick } = require('./grounds');
const { grantProgress, combinedProgress, buildProgressionPayload } = require('./xpSystem');
const {
    ACTIONS,
    COUNTER_FOR,
    ITEM_BY_ID,
    LOGIN_PASS_XP,
    PASS,
    QUEST_CHEST,
    dayIndex,
    earnedItems,
    economyState,
    economySummary,
    loginState,
    normalizeEconomy,
    passActive,
    passReward,
    passState,
    questBoard,
    firstSave
} = require('./economy');
const { addGames, addRounds, newRounds, nextStreak } = require('./extreme-pay.mjs');
const { DAILY, cardGames, games: dailyGames, history, settleDays } = require('./daily-run.mjs');
const { dayNumber, calendarDay, dayKnown } = require('./game-day.mjs');
const { weekOf } = require('../astro/src/lib/week.mjs');
const { NEXT } = require('../astro/src/lib/next-pay.mjs');
const { nextOpponent } = require('./next-opponent.mjs');
const { validGuess, hasReceipt } = require('./next-guess');
const { addDays, newSave: newMystery } = require('../astro/src/lib/mystery.mjs');
const { addDays: addRares, newSave: newRare } = require('../astro/src/lib/rare-day.mjs');
const { PAY: BRACKET_PAY, newSave: newBracket } = require('../astro/src/lib/bracket.mjs');
const { PAY: BEAT_PAY, newSave: newBeat } = require('../astro/src/lib/beat.mjs');
const { KEPT_DAYS: LION_DAYS, dayOf: lionDay, newSave: newLion, payFor: payForLion, paying: payingLions } = require('./lion-pay.mjs');
const collection = require('./collection');
const { keptFor, goldOpen } = require('./win-sets');

// A reward that can't be given (not ready, already claimed, not enough BattlePoints).
class RewardError extends Error {
    constructor(status, message) {
        super(message);
        this.name = 'RewardError';
        this.status = status;
    }
}

function normalizeClaimPart(value, maxLength = 120) {
    return String(value || '')
        .trim()
        .replace(/[^a-zA-Z0-9:_|.-]/g, '-')
        .slice(0, maxLength);
}

function buildRewardClaimKey(userId, action, sourceId) {
    const normalizedUserId = normalizeClaimPart(userId, 64);
    const normalizedAction = normalizeClaimPart(action, 64);
    const normalizedSource = normalizeClaimPart(sourceId, 120);
    if (!normalizedUserId || !normalizedAction || !normalizedSource) {
        throw new Error('Reward claims require user, action, and source identifiers');
    }
    return `${normalizedUserId}:${normalizedAction}:${normalizedSource}`;
}

function itemView(id) {
    const item = ITEM_BY_ID.get(id);
    return item ? { id: item.id, kind: item.kind, name: item.name } : null;
}

function saveEconomy(user, eco) {
    user.economy = eco;
    user.markModified('economy');
}

// Daily rewards run in a transaction. The old economy and the appended
// positions belong to that snapshot, and a write conflict replays the work.
// The first save (or a repaired list) can still replace the whole value.
function saveGameEconomy(user, eco) {
    const before = user.economy;
    if (!before || typeof before !== 'object' || Array.isArray(before) || user.isNew ||
        user.isModified('economy')) return saveEconomy(user, eco);

    const paths = [];
    function changed(path, old, next, game = false) {
        if (isDeepStrictEqual(old, next)) return;
        if (Array.isArray(old) && Array.isArray(next) && next.length > old.length &&
            old.every((row, i) => isDeepStrictEqual(row, next[i]))) {
            for (let i = old.length; i < next.length; i++) paths.push(path + '.' + i);
        } else if (game && old && next && typeof old === 'object' && !Array.isArray(old)) {
            for (const k of new Set([...Object.keys(old), ...Object.keys(next)])) {
                changed(path + '.' + k, old[k], next[k]);
            }
        } else paths.push(path);
    }
    for (const k of new Set([...Object.keys(before), ...Object.keys(eco)])) {
        changed('economy.' + k, before[k], eco[k], dailyGames.includes(k) || k === 'rounds');
    }
    user.economy = eco;
    user.unmarkModified('economy');
    for (const path of paths) user.markModified(path);
}

function addWeeklyXp(user, xp, now) {
    const n = weekOf(now);
    if (xp > 0 && n >= 1 && !(user.week?.n > n)) {
        // Keep the final standings available after players start their next week.
        if (user.week?.n === n - 1) user.previousWeek = { n: user.week.n, xp: user.week.xp, at: user.week.at };
        const previous = user.week?.n === n ? user.week.xp : 0;
        user.week = { n, xp: previous + xp, at: new Date(now) };
    }
}

// Adds BattlePoints, XP (with level-up BattlePoints) and pass XP (while the season runs).
function applyGrant(user, eco, { coins = 0, xp = 0, pass = 0 }, now) {
    if (!coins && !xp && !pass) return { coins: 0, xp: 0, pass: 0, levelsGained: [], levelCoins: 0 };
    const xpResult = grantProgress(user, xp);
    const passXp = passActive(now) ? pass : 0;
    const levelCoins = xpResult.totalBpEarned;
    const total = coins + levelCoins;
    user.level = xpResult.level;
    user.xp = xpResult.xp;
    user.lifetimeXp = (user.lifetimeXp || 0) + xp;
    addWeeklyXp(user, xp, now);
    user.battlePoints = (user.battlePoints || 0) + total;
    eco.pass.xp += passXp;
    return { coins: total, xp, pass: passXp, lifted: xpResult.lifted, levelsGained: xpResult.levelsGained, levelCoins };
}

function payload(user, eco, now, fields = {}) {
    const applied = fields.applied || { coins: 0, xp: 0, pass: 0, levelsGained: [], levelCoins: 0 };
    return {
        awarded: applied.coins > 0 || applied.xp > 0 || applied.pass > 0 || Boolean(fields.unlocked?.length),
        duplicate: false,
        coins: applied.coins,
        xp: applied.xp,
        pass: applied.pass,
        // Older clients read these.
        xpAdded: applied.xp,
        bpAdded: applied.coins,
        leveledUp: Boolean(applied.lifted || applied.levelsGained.length),
        levelsGained: applied.levelsGained,
        levelCoins: applied.levelCoins,
        newLevel: applied.lifted || applied.levelsGained.length ? user.level : null,
        unlocked: (fields.unlocked || []).map(itemView).filter(Boolean),
        wallet: user.battlePoints || 0,
        progression: buildProgressionPayload(user),
        economy: { ...economySummary(eco, now), place: placeOf(user), pickedPlace: canPick(user, eco.place) },
        ...fields.extra
    };
}

async function inUserTransaction(userId, work) {
    await waitForIndexes(RewardClaim);
    const session = await mongoose.startSession();
    try {
        let result;
        let username = null;
        let crossing;
        await session.withTransaction(async () => {
            const user = await User.findById(userId).session(session);
            if (!user) throw new RewardError(404, 'User not found');
            // A second device may have advanced the date while this request was waiting.
            if (dayKnown() && user.gameDay > dayNumber()) throw new RewardError(409, 'The day changed. Try again.');
            username = user.username;
            const before = { n: user.week?.n, xp: user.week?.xp };
            result = await work(user, session);
            const previous = before.n === user.week?.n ? before.xp || 0 : 0;
            crossing = user.week?.xp > Math.max(previous, 100)
                ? { previous, from: user._id, week: user.week, now: user.week.at } : null;
        });
        // Only after the commit: a retried or aborted transaction must not post.
        if (crossing) await tell('passed', crossing);
        for (const guess of result?.opened || []) {
            if (guess.right) await tell('guess', { to: userId, day: guess.day });
        }
        if (result?.leveledUp) await announceLevelUp(username, result.newLevel, userId);
        return result;
    } finally {
        await session.endSession();
    }
}

// The level-up entry in the event log. A failed write never fails the reward.
async function announceLevelUp(username, level, userId) {
    try {
        await require('./site-events').recordSiteEvent('level_up', { username, level }, null, userId);
    } catch (error) {
        console.warn('level_up notify failed:', error.message);
    }
}

// Keeps the player's save as it is right now. The first copy stays, whatever happens later.
async function backUp(session, user, now) {
    const { level, xp, lifetimeXp, prestige, prestigeFrom, battlePoints, economy } = user.toObject();
    await SaveBackup.updateOne({ _id: user._id }, { $setOnInsert: { level, xp, lifetimeXp, prestige, prestigeFrom, battlePoints, economy: economy ?? null, takenAt: new Date(now) } }, { upsert: true, session });
}

async function recordClaims(session, user, claims, now) {
    // Without a confirmed unique index, read the ledger in the same snapshot
    // as the balance. Racing writers update the same user, so Mongo retries
    // the loser with a fresh snapshot that now includes the winning receipt.
    if (indexUnconfirmed(RewardClaim)) {
        const keys = claims.map(claim => claim.claimKey);
        if (new Set(keys).size !== keys.length || await RewardClaim.exists({ claimKey: { $in: keys } }).session(session)) {
            throw Object.assign(new Error('Reward already claimed'), { code: 11000 });
        }
    }
    await RewardClaim.create(claims.map((claim) => ({
        claimKey: claim.claimKey,
        userId: user._id,
        action: claim.action,
        sourceId: normalizeClaimPart(claim.sourceId, 160),
        xpAwarded: claim.xp || 0,
        bpAwarded: claim.coins || 0,
        appliedAt: new Date(now)
    })), { session, ordered: true });
}

async function loadDuplicateResult(userId, action, claimKey, now = Date.now()) {
    const user = await User.findById(userId);
    if (!user) throw new Error('Reward user not found');
    const eco = normalizeEconomy(user.economy, dayIndex(now));
    return { ...payload(user, eco, now), awarded: false, duplicate: true, action, claimKey };
}

// ---------------------------------------------------------------- paid actions

// Pays one action (a fight call, a vote, a comment...). `call` = { correct } for a
// fight call. The action always counts toward quests and titles; it pays BattlePoints, XP
// and pass XP for the first ACTIONS[action].cap times each local day.
async function awardUserReward({ userId, action, sourceId, call = null, qualifyingReply = false, now = Date.now() }) {
    const def = ACTIONS[action];
    if (!def) throw new Error(`Unsupported reward action: ${action}`);
    const claimKey = buildRewardClaimKey(userId, action, sourceId);

    try {
        return await inUserTransaction(userId, async (user, session) => {
            const eco = normalizeEconomy(user.economy, dayIndex(now));
            const before = new Set(eco.owned);
            const counts = eco.today.n;
            const counter = COUNTER_FOR[action];
            counts[counter] = (counts[counter] || 0) + 1;
            eco.lifetime[action] = (eco.lifetime[action] || 0) + 1;

            const paidKey = `paid:${action}`;
            const paid = (counts[paidKey] || 0) < def.cap;
            if (paid) counts[paidKey] = (counts[paidKey] || 0) + 1;
            const grant = paid ? { coins: def.coins, xp: def.xp, pass: def.pass } : { coins: 0, xp: 0, pass: 0 };

            // One real reply a day counts for the Debate Club title, wherever it was posted.
            if (action === 'reply' && qualifyingReply && !counts.community_reply) {
                counts.community_reply = 1;
                eco.lifetime.replyDays = (eco.lifetime.replyDays || 0) + 1;
            }
            let callResult = null;
            if (action === 'matchup_call' && call) {
                const { streak: previous, best } = eco.call;
                // Right calls are only counted, for the screen. Nothing is paid or unlocked for them.
                if (call.correct) {
                    eco.call.streak += 1;
                    eco.call.best = Math.max(eco.call.best, eco.call.streak);
                    counts.call_correct = (counts.call_correct || 0) + 1;
                    eco.lifetime.call_correct = (eco.lifetime.call_correct || 0) + 1;
                } else {
                    eco.call.streak = 0;
                }
                callResult = { correct: Boolean(call.correct), ...eco.call, previous, newBest: eco.call.best > best };
            }

            // Once-ever rewards remember what they were for (the claim key stops repeats).
            if (action === 'episode_watch' && !eco.watched.includes(sourceId)) eco.watched.push(sourceId);
            if (action === 'social_follow' && !eco.follows.includes(sourceId)) eco.follows.push(sourceId);

            for (const id of earnedItems(eco)) if (!eco.owned.includes(id)) eco.owned.push(id);
            const unlocked = eco.owned.filter((id) => !before.has(id));
            const applied = applyGrant(user, eco, grant, now);
            await recordClaims(session, user, [{ claimKey, action, sourceId, xp: applied.xp, coins: applied.coins }], now);
            saveEconomy(user, eco);
            await user.save({ session, validateModifiedOnly: true });
            return payload(user, eco, now, { applied, unlocked, extra: { action, claimKey, capped: !paid, call: callResult } });
        });
    } catch (error) {
        if (error?.code === 11000) return loadDuplicateResult(userId, action, claimKey, now);
        throw error;
    }
}

// All daily games and device imports settle in the same user transaction. Mongo retries a racing
// writer against the latest run. Per-game counters and claim keys still work with the previous release.
function saveDays(eco, name, open, today, migrated) {
    if (cardGames.includes(name)) return require('./game-day.js').addDays(eco, name, open);
    if (name === 'extreme') {
        // Keep the old gift-seeded counter for rollback. Once migrated, only actual fights can
        // supply a per-game minimum. The shared counter already includes any inherited gift days.
        let days;
        if (eco.extreme) days = addGames(eco.extreme, open, today);
        else ({ save: eco.extreme, days } = firstSave(eco.login, open, today));
        if (migrated && eco.login.run) {
            const record = new Map();
            let own = {};
            for (const row of eco.extreme.days) {
                const day = row?.[0];
                if (!Number.isSafeInteger(day)) continue;
                own = { ...nextStreak(own, day), last: day };
                record.set(day, own.streak);
            }
            for (const row of days) row.streak = record.get(row.day);
        }
        return days;
    }
    if (name === 'ton') return require('./one-ton').addDays(eco.ton, open);
    if (name === 'mystery') return addDays(eco.mystery ||= newMystery(), open);
    return addRares(eco.rare ||= newRare(), open);
}

async function recordTransaction(userId, work) {
    // The first save on a new database: the collection has to stand before a payment writes into it.
    await waitForIndexes(require('./models/GameRound'), RewardClaim);
    for (let attempt = 0; ; attempt++) {
        try { return await inUserTransaction(userId, work); }
        catch (error) {
            if (!error.recordRace) throw error;
            if (attempt >= 4) throw new Error('Could not reserve a game round.', { cause: error });
        }
    }
}

function paidRounds(eco, user, rounds, today) {
    // A late finish is paid against its original starts and claim keys.
    // Never manufacture starts from a submitted result or from a client date.
    const saved = eco.rounds ||= newRounds();
    const previous = user.starts?.day === today - 1 ? user.starts : user.starts?.previous;
    const yesterday = saved.day === today - 1 ? { ...newRounds(), day: saved.day, rounds: [...saved.rounds] }
        : saved.previous?.day === today - 1 ? { ...saved.previous, rounds: [...saved.previous.rounds] } : newRounds();
    const late = addRounds(yesterday, rounds.filter(r => r.start && previous?.answers?.[r.start]), today - 1, previous);
    if (yesterday.rounds.length) saved.previous = yesterday;
    else delete saved.previous;
    saved.played += late.rounds.length;
    saved.top = Math.max(saved.top, yesterday.top);
    const extra = addRounds(saved, rounds, today, user.starts);
    const slots = [...late.rounds.map(round => [today - 1, round]), ...extra.rounds.map(round => [today, round])];
    extra.rounds.push(...late.rounds);
    extra.coins += late.coins;
    extra.xp += late.xp;
    return { extra, slots };
}

async function claimGames(userId, batch, now = Date.now(), rounds = [], action = 'daily_games', saved) {
    const today = dayNumber(now);
    if (batch.ton?.length) await waitForIndexes(require('./models/TonRun'), require('./models/GameRound'), RewardClaim);
    let player;
    try {
        const reward = await recordTransaction(userId, async (user, session) => {
            player = user;
            const eco = normalizeEconomy(user.economy, dayIndex(now));
            const before = new Set(eco.owned);
            await require('./game-rounds').saveDays(user._id, batch, now, session);
            // Project all live game counters before the first writer settles a date. A second game
            // finishing at the same moment must not get a different bonus because it arrived later.
            const previous = dailyGames.map(name => eco[name]).filter(Boolean).map(({ last, streak, shield }) => ({ last, streak, shield }));
            const historical = eco.run.last !== null && dailyGames.some(name => batch[name]?.some(game => game.day < eco.run.last));
            const dates = historical ? history(eco, today) : [];
            const days = [];
            let first = Boolean(batch.extreme && !eco.rounds);
            let duplicate = rounds.length > 0;
            const { extra, slots } = batch.extreme ? paidRounds(eco, user, rounds, today) : { extra: { rounds: [], coins: 0, xp: 0 }, slots: [] };
            const latest = {};
            const firstTon = !eco.ton?.game;
            const runs = batch.ton?.length ? await require('./one-ton').keepDays(user._id, eco, batch.ton, now, session) : [];
            if (batch.ton?.length) {
                first ||= firstTon && runs.length > 0;
                duplicate ||= runs.length < batch.ton.length;
            }
            for (const name of dailyGames) {
                if (!batch[name]?.length) continue;
                const save = eco[name];
                const open = name === 'ton' ? runs : batch[name].filter(game => !save || ((save.last === null || game.day > save.last) && game.day >= today - 1));
                duplicate ||= open.length < batch[name].length;
                const played = open.filter(game => DAILY[name].finished(game) &&
                    (name !== 'extreme' || !Object.hasOwn(user.pastScores || {}, game.day))).sort((a, b) => a.day - b.day);
                if (!played.length) continue;
                first ||= !save;
                const results = saveDays(eco, name, played, today, Boolean(user.economy?.run));
                for (const result of results) days.push({ ...result, name });
                latest[name] = { game: played.at(-1), result: days.at(-1) };
            }
            if (!days.length && !extra.rounds.length && !runs.length) return payload(user, eco, now, { extra: { action, duplicate, days: [], rounds: null } });
            if (first) await backUp(session, user, now);
            for (const row of days) {
                if (row.day === eco.run.last) row.streak = eco.run.days;
                else for (const old of previous) {
                    // A rollback-only gift counter can be ahead of the game record.
                    if (old.last === eco.run.last && old.streak > eco.run.days) continue;
                    row.streak = Math.max(row.streak, nextStreak(old, row.day).streak);
                }
            }
            if (days.length) settleDays(eco.run, days, today, dates);
            for (const [name, { game, result }] of Object.entries(latest)) {
                const { day, points, coins, xp, lines, streak, shielded } = result;
                if (name === 'ton' && game.day < eco.ton.game.day) continue;
                const detail = name === 'ton' ? { picks: game.picks, stopped: game.stopped }
                    : cardGames.includes(name) ? { picks: game.picks, points, grades: game.grades }
                    : name === 'extreme' ? { picks: game.picks, score: game.score }
                    : name === 'mystery' ? { tries: game.tries, found: game.found, points }
                    : { typed: game.typed, picks: game.picks, points, ...(game.tongue && { tongue: game.tongue }) };
                eco[name].game = { day, ...detail, coins, xp, lines, streak, shielded };
            }
            for (const id of earnedItems(eco)) if (!eco.owned.includes(id)) eco.owned.push(id);
            const total = key => days.reduce((sum, day) => sum + day[key], extra[key]);
            const applied = applyGrant(user, eco, { coins: total('coins'), xp: total('xp') }, now);
            const claims = days.map(({ name, day, xp, coins }) => ({
                action: DAILY[name].action, sourceId: String(day), xp, coins
            }));
            for (const [date, round] of slots) claims.push({
                action: 'extreme_round', sourceId: `${date}:${round}`, xp: extra.xp / extra.rounds.length, coins: extra.coins / extra.rounds.length
            });
            if (claims.length) await recordClaims(session, user, claims.map(c => ({ ...c, claimKey: buildRewardClaimKey(userId, c.action, c.sourceId) })), now);
            saveGameEconomy(user, eco);
            await user.save({ session, validateModifiedOnly: true });
            return payload(user, eco, now, { applied, unlocked: eco.owned.filter(id => !before.has(id)), extra: { action, days, rounds: extra.rounds.length ? extra : null } });
        });
        // Only share the winning transaction's document. Never expose it in the response.
        if (saved) saved.user = player;
        if (batch.rare?.length && reward.days?.length) {
            await require('./rare-board').attach(reward, player, batch.rare, now);
        }
        return reward;
    } catch (error) {
        if (error?.code === 11000) return loadDuplicateResult(userId, action, null, now);
        throw error;
    }
}

const claimExtreme = (id, games, now, rounds, saved) => claimGames(id, { extreme: games }, now, rounds, games.length ? DAILY.extreme.action : 'extreme_round', saved);
const claimMystery = (id, games, now) => claimGames(id, { mystery: games }, now, [], DAILY.mystery.action);
const claimRare = (id, games, now) => claimGames(id, { rare: games }, now, [], DAILY.rare.action);

// Only this part of the save changes, even if a new local day has reset the view of the quests.
async function saveNext(session, user, eco) {
    user.set('economy.next', eco.next);
    await user.save({ session, validateModifiedOnly: true });
}

async function keepNext(userId, guess, now = Date.now()) {
    if (!validGuess(guess) || guess.day !== calendarDay(now) + 1 || !nextOpponent(guess.day)) {
        throw new RewardError(400, 'Choose an animal for tomorrow’s fights.');
    }
    return inUserTransaction(userId, async (user, session) => {
        const eco = normalizeEconomy(user.economy, dayIndex(now));
        const kept = eco.next?.guess;
        if (kept?.day === guess.day) return kept;
        // A new lock can reach the server before the request to open yesterday’s guess.
        const earlier = [...(eco.next?.earlier || [])];
        if (kept) earlier.push(kept);
        eco.next = { guess: { day: guess.day, animal: guess.animal }, ...(earlier.length && { earlier }) };
        if (!user.economy?.next) await backUp(session, user, now);
        await saveNext(session, user, eco);
        return eco.next.guess;
    });
}

async function claimNext(userId, guesses = [], now = Date.now()) {
    const today = calendarDay(now);
    const action = 'next_opponent';
    const key = (day) => buildRewardClaimKey(userId, action, String(day));
    const guests = new Map();
    for (const one of guesses) {
        if (!hasReceipt(one) || one.day < today - 7 || one.day > today + 1 || guests.has(one.day)) continue;
        if (nextOpponent(one.day)) guests.set(one.day, { day: one.day, animal: one.animal });
    }
    try {
        return await inUserTransaction(userId, async (user, session) => {
            const eco = normalizeEconomy(user.economy, dayIndex(now));
            const pending = new Map(guests);
            for (const one of eco.next?.earlier || []) pending.set(one.day, one);
            const kept = eco.next?.guess;
            if (kept) pending.set(kept.day, kept);
            const guess = pending.get(today + 1) || null;
            pending.delete(today + 1);
            const later = [...pending.values()].filter(one => one.day > today);
            const days = [...pending.keys()].filter(day => day <= today).sort((a, b) => a - b);
            const paid = days.length ? await RewardClaim.find({ claimKey: { $in: days.map(key) } }, 'claimKey').session(session).lean() : [];
            const had = new Set(paid.map(({ claimKey }) => claimKey));
            const opened = [];
            for (const day of days) {
                if (had.has(key(day))) continue;
                const animal = nextOpponent(day)?.slug;
                if (!animal) continue;
                const pick = pending.get(day).animal;
                const right = pick === animal;
                opened.push({ day, animal, guess: pick, right, ...(right ? NEXT.right : NEXT.tried) });
            }
            const changed = opened.length || guess?.day !== user.economy?.next?.guess?.day || eco.next?.earlier?.length;
            if (changed && !user.economy?.next) await backUp(session, user, now);
            let applied;
            if (opened.length) {
                const total = (field) => opened.reduce((sum, one) => sum + one[field], 0);
                applied = applyGrant(user, eco, { coins: total('coins'), xp: total('xp') }, now);
                await recordClaims(session, user, opened.map(({ day, coins, xp }) => ({
                    claimKey: key(day), action, sourceId: String(day), coins, xp
                })), now);
            }
            if (changed) {
                eco.next = { guess, ...(later.length && { earlier: later }) };
                await saveNext(session, user, eco);
            }
            return payload(user, eco, now, { applied, extra: { action, opened, duplicate: !opened.length && had.size > 0 } });
        });
    } catch (error) {
        if (error?.code === 11000) return { ...await loadDuplicateResult(userId, action, null, now), opened: [] };
        throw error;
    }
}

// ---------------------------------------------------------------- Animal Bracket

// Finished brackets (lib/bracket.js), and lists of animals somebody could beat (lib/beat.js). Each is saved once. The first one of a day pays,
// the same for everybody. Both keep { last, done } in the account's economy.
const ROUNDS = Object.freeze({
    animal_bracket: { key: 'bracket', pay: BRACKET_PAY, fresh: newBracket },
    beat_list: { key: 'beat', pay: BEAT_PAY, fresh: newBeat }
});
async function claimBracket(userId, ids, now = Date.now(), sent = []) {
    const rows = sent.length ? await require('./game-rounds').verify(
        sent.filter(one => ids.includes(one?.id)).map(({ id, picks }) => ({ game: 'bracket', id, picks, d: dayNumber(now) })), dayNumber(now)
    ) : [];
    return claimRound('animal_bracket', userId, ids, now, rows);
}
const claimBeat = (userId, ids, now) => claimRound('beat_list', userId, ids, now);
async function claimRound(action, userId, ids, now = Date.now(), rows = []) {
    const { key, pay, fresh } = ROUNDS[action];
    const today = dayNumber(now);
    try {
        return await recordTransaction(userId, async (user, session) => {
            if (rows.length) await require('./game-rounds').store(user._id, rows, now, session);
            const eco = normalizeEconomy(user.economy, dayIndex(now));
            const before = new Set(eco.owned);
            const open = ids.filter((id) => !eco[key]?.done.includes(id));
            if (!open.length) return payload(user, eco, now, { extra: { action, duplicate: ids.length > 0, [key]: null } });
            if (!eco[key]) {
                await backUp(session, user, now);
                eco[key] = fresh();
            }
            const pays = eco[key].last === null || eco[key].last < today;
            eco[key].done.push(...open);
            let applied;
            if (pays) {
                eco[key].last = today;
                applied = applyGrant(user, eco, pay, now);
                await recordClaims(session, user, [{ claimKey: buildRewardClaimKey(userId, action, String(today)), action, sourceId: String(open[0]), ...pay }], now);
            }
            saveEconomy(user, eco);
            await user.save({ session, validateModifiedOnly: true });
            return payload(user, eco, now, { applied, unlocked: eco.owned.filter((id) => !before.has(id)), extra: { action, [key]: pays ? pay : null } });
        });
    } catch (error) {
        if (error?.code === 11000) return loadDuplicateResult(userId, action, null, now);
        throw error;
    }
}

// ---------------------------------------------------------------- Don't Wake the Lion

// Finished parties, signed by their room (lib/lion.js). Each pays an account once, and a few of them a day, by the day they were played.
async function claimLion(userId, games, now = Date.now()) {
    const sourceOf = ({ party, game }) => `${party}-${game}`;
    const keyOf = (game) => buildRewardClaimKey(userId, 'lion', sourceOf(game));
    try {
        return await inUserTransaction(userId, async (user, session) => {
            const eco = normalizeEconomy(user.economy, dayIndex(now));
            const before = new Set(eco.owned);
            const had = new Set((await RewardClaim.find({ claimKey: { $in: games.map(keyOf) } }, 'claimKey').session(session).lean()).map(({ claimKey }) => claimKey));
            const open = payingLions(games.filter((game) => !had.has(keyOf(game))), eco.lion?.days, now);
            if (!open.length) return payload(user, eco, now, { extra: { action: 'lion', duplicate: had.size > 0, games: [] } });
            if (!eco.lion) {
                await backUp(session, user, now);
                eco.lion = newLion();
            }
            // Paid parties before full records had only counts. Never add today's receipt twice.
            eco.lion.beforeRecord ||= { played: eco.lion.played, won: eco.lion.won };
            for (const game of open) {
                eco.lion.days[lionDay(game, now)] = (eco.lion.days[lionDay(game, now)] || 0) + 1;
                eco.lion.played += 1;
                eco.lion.won += game.place === 1 ? 1 : 0;
                eco.lion.named += game.named;
            }
            for (const day of Object.keys(eco.lion.days)) if (Number(day) < dayIndex(now) - LION_DAYS - 1) delete eco.lion.days[day];
            const pays = open.map(payForLion);
            const total = (key) => pays.reduce((sum, pay) => sum + pay[key], 0);
            for (const id of earnedItems(eco)) if (!eco.owned.includes(id)) eco.owned.push(id);
            const applied = applyGrant(user, eco, { coins: total('coins'), xp: total('xp') }, now);
            await recordClaims(session, user, open.map((game, at) => ({ claimKey: keyOf(game), action: 'lion', sourceId: sourceOf(game), xp: pays[at].xp, coins: pays[at].coins })), now);
            saveEconomy(user, eco);
            await user.save({ session, validateModifiedOnly: true });
            return payload(user, eco, now, { applied, unlocked: eco.owned.filter((id) => !before.has(id)), extra: { action: 'lion', games: pays } });
        });
    } catch (error) {
        if (error?.code === 11000) return loadDuplicateResult(userId, 'lion', null, now);
        throw error;
    }
}

// ---------------------------------------------------------------- claims

async function claimDaily(userId, now = Date.now()) {
    const today = dayIndex(now);
    return inUserTransaction(userId, async (user, session) => {
        const eco = normalizeEconomy(user.economy, today);
        const state = loginState(eco.login, today);
        if (!state.claimable) throw new RewardError(409, 'Today\'s reward is already claimed. Come back tomorrow.');
        const before = new Set(eco.owned);
        eco.login = {
            day: today,
            step: state.step,
            run: state.run,
            best: Math.max(Number(eco.login.best) || 0, state.run),
            savedDay: state.shielded ? today : eco.login.savedDay ?? null
        };
        for (const id of earnedItems(eco)) if (!eco.owned.includes(id)) eco.owned.push(id);
        const applied = applyGrant(user, eco, { coins: state.reward.coins, xp: state.reward.xp, pass: LOGIN_PASS_XP }, now);
        await recordClaims(session, user, [{ claimKey: buildRewardClaimKey(userId, 'daily_login', today), action: 'daily_login', sourceId: today, xp: applied.xp, coins: applied.coins }], now);
        saveEconomy(user, eco);
        await user.save({ session, validateModifiedOnly: true });
        return payload(user, eco, now, { applied, unlocked: eco.owned.filter((id) => !before.has(id)), extra: { login: { step: state.step, run: state.run, shielded: state.shielded } } });
    });
}

async function claimQuest(userId, slot, now = Date.now()) {
    const today = dayIndex(now);
    return inUserTransaction(userId, async (user, session) => {
        const eco = normalizeEconomy(user.economy, today);
        const quest = questBoard(eco, today)[slot];
        if (!quest) throw new RewardError(400, 'Unknown quest');
        if (quest.claimed) throw new RewardError(409, 'That quest is already claimed.');
        if (!quest.done) throw new RewardError(409, 'That quest isn\'t finished yet.');
        eco.quests.claimed.push(slot);
        const applied = applyGrant(user, eco, { coins: quest.coins, xp: quest.xp, pass: quest.pass }, now);
        await recordClaims(session, user, [{ claimKey: buildRewardClaimKey(userId, 'quest', `${today}:${slot}`), action: 'quest', sourceId: `${today}:${slot}`, xp: applied.xp, coins: applied.coins }], now);
        saveEconomy(user, eco);
        await user.save({ session, validateModifiedOnly: true });
        return payload(user, eco, now, { applied, extra: { quest: slot } });
    });
}

async function claimChest(userId, now = Date.now()) {
    const today = dayIndex(now);
    return inUserTransaction(userId, async (user, session) => {
        const eco = normalizeEconomy(user.economy, today);
        if (eco.quests.chest) throw new RewardError(409, 'Today\'s chest is already open.');
        if (!questBoard(eco, today).every((quest) => quest.claimed)) throw new RewardError(409, 'Claim all three quests to open the chest.');
        eco.quests.chest = true;
        const applied = applyGrant(user, eco, QUEST_CHEST, now);
        await recordClaims(session, user, [{ claimKey: buildRewardClaimKey(userId, 'quest_chest', today), action: 'quest_chest', sourceId: today, xp: applied.xp, coins: applied.coins }], now);
        saveEconomy(user, eco);
        await user.save({ session, validateModifiedOnly: true });
        return payload(user, eco, now, { applied });
    });
}

// Claims every Season Pass tier reached and not claimed yet.
async function claimPass(userId, now = Date.now()) {
    return inUserTransaction(userId, async (user, session) => {
        const eco = normalizeEconomy(user.economy, dayIndex(now));
        const ready = passState(eco, now).tiers.filter((tier) => tier.reached && !tier.claimed).map((tier) => tier.tier);
        if (!ready.length) throw new RewardError(409, 'No pass tiers are ready to claim.');
        const before = new Set(eco.owned);
        let coins = 0;
        for (const tier of ready) {
            const reward = passReward(tier);
            coins += reward.coins;
            if (reward.item && !eco.owned.includes(reward.item)) eco.owned.push(reward.item);
            eco.pass.claimed.push(tier);
        }
        const applied = applyGrant(user, eco, { coins }, now);
        await recordClaims(session, user, ready.map((tier) => ({
            claimKey: buildRewardClaimKey(userId, 'pass', `${PASS.season}:${tier}`),
            action: 'pass',
            sourceId: `${PASS.season}:${tier}`,
            coins: passReward(tier).coins
        })), now);
        saveEconomy(user, eco);
        await user.save({ session, validateModifiedOnly: true });
        return payload(user, eco, now, { applied, unlocked: eco.owned.filter((id) => !before.has(id)), extra: { tiers: ready } });
    });
}

// ---------------------------------------------------------------- looks

async function buyItem(userId, itemId, now = Date.now()) {
    const item = ITEM_BY_ID.get(String(itemId || ''));
    if (!item || !item.price) throw new RewardError(400, 'That look isn\'t in the shop.');
    return inUserTransaction(userId, async (user, session) => {
        const eco = normalizeEconomy(user.economy, dayIndex(now));
        if (eco.owned.includes(item.id)) throw new RewardError(409, `You already own ${item.name}.`);
        if ((user.battlePoints || 0) < item.price) throw new RewardError(409, `You need ${item.price - (user.battlePoints || 0)} more BattlePoints for ${item.name}.`);
        user.battlePoints -= item.price;
        eco.owned.push(item.id);
        eco[item.kind] = item.id;
        saveEconomy(user, eco);
        await user.save({ session, validateModifiedOnly: true });
        return { ...payload(user, eco, now), spent: item.price, bought: itemView(item.id) };
    });
}

async function pickPlace(userId, slug) {
    return inUserTransaction(userId, async (user, session) => {
        const kept = slug === 'gold' && !goldOpen(user) ? await keptFor(user, true, { session }) : undefined;
        if (!canPick(user, slug, kept)) throw new RewardError(400, 'That place is not open.');
        user.set('economy.place', slug);
        user.markModified('economy.place');
        await user.save({ session, validateModifiedOnly: true });
        return { place: slug };
    });
}

async function equipItem(userId, kind, itemId, now = Date.now()) {
    if (kind !== 'frame' && kind !== 'title') throw new RewardError(400, 'Choose a frame or a title.');
    const id = itemId ? String(itemId) : null;
    const item = id ? ITEM_BY_ID.get(id) : null;
    if (id && (!item || item.kind !== kind)) throw new RewardError(400, 'Unknown look.');
    return inUserTransaction(userId, async (user, session) => {
        const eco = normalizeEconomy(user.economy, dayIndex(now));
        if (item && !item.free && !eco.owned.includes(item.id)) throw new RewardError(409, `You don't own ${item.name} yet.`);
        eco[kind] = item ? item.id : null;
        saveEconomy(user, eco);
        await user.save({ session, validateModifiedOnly: true });
        return payload(user, eco, now);
    });
}

// ---------------------------------------------------------------- the card collection

// The card's entry in the event log, after the commit. Never fails the card.
async function announceCard(username, card, from, userId) {
    try {
        await require('./site-events').recordSiteEvent('card_collected', { username, card: card.name, tier: card.tier, from }, null, userId);
    } catch (error) {
        console.warn('card notify failed:', error.message);
    }
}

function cardResult(user, eco, now, card, from, fields = {}) {
    return payload(user, eco, now, {
        applied: fields.applied,
        extra: {
            card: { slug: card.slug, name: card.name, tier: card.tier },
            from,
            added: fields.added !== false,
            spent: fields.spent || 0,
            collection: collection.collectionState(eco, now, fields.kept)
        }
    });
}

// Runs a card change in the player's transaction and announces a new card after the commit.
async function cardChange(userId, work) {
    let username = null;
    const result = await inUserTransaction(userId, async (user, session) => {
        username = user.username;
        return work(user, session, await keptFor(user, true, { session }));
    });
    if (result?.added && result.card) await announceCard(username, result.card, result.from, userId);
    return result;
}

// The starter: one of three, once.
async function claimStarter(userId, slug, now = Date.now()) {
    const card = collection.cardFor(slug);
    if (!card || !collection.STARTERS.includes(card.slug)) throw new RewardError(400, 'Pick one of the three starter cards.');
    return cardChange(userId, async (user, session, kept) => {
        const eco = normalizeEconomy(user.economy, dayIndex(now));
        if (collection.normalizeCollection(eco).starter) throw new RewardError(409, 'You already picked your starter.');
        // The one free pick is not spent on a card that is already there.
        const added = !kept[card.slug] && collection.addCard(eco, card.slug, 'starter', now);
        if (!added) throw new RewardError(409, 'You already have that card. Pick another one.');
        eco.starter = card.slug;
        await recordClaims(session, user, [{ claimKey: buildRewardClaimKey(userId, 'card_starter', 'starter'), action: 'card_starter', sourceId: card.slug }], now);
        saveEconomy(user, eco);
        await user.save({ session, validateModifiedOnly: true });
        return cardResult(user, eco, now, card, 'starter', { added, kept });
    });
}

// The card of the day, free once a day. Already collected: a quarter of its price in BattlePoints instead.
async function claimDailyCard(userId, now = Date.now()) {
    const today = dayIndex(now);
    const card = collection.dailyCard(today);
    return cardChange(userId, async (user, session, kept) => {
        const eco = normalizeEconomy(user.economy, today);
        if (collection.normalizeCollection(eco).dailyDay === today) throw new RewardError(409, 'Today\'s card is already claimed. A new one comes at midnight, your time.');
        eco.cardDay = today;
        const added = !kept[card.slug] && collection.addCard(eco, card.slug, 'daily', now);
        const applied = added ? undefined : applyGrant(user, eco, { coins: Math.round(collection.priceOf(card) / 4) }, now);
        await recordClaims(session, user, [{ claimKey: buildRewardClaimKey(userId, 'card_daily', today), action: 'card_daily', sourceId: `${today}:${card.slug}`, coins: applied?.coins || 0 }], now);
        saveEconomy(user, eco);
        await user.save({ session, validateModifiedOnly: true });
        return cardResult(user, eco, now, card, 'daily', { added, applied, kept });
    });
}

// Any card, by name, for BattlePoints (PRICES by tier).
async function buyCard(userId, slug, now = Date.now()) {
    const card = collection.cardFor(slug);
    if (!card) throw new RewardError(400, 'That card isn\'t in the collection.');
    const price = collection.priceOf(card);
    return cardChange(userId, async (user, session, kept) => {
        const eco = normalizeEconomy(user.economy, dayIndex(now));
        if (kept[card.slug]) throw new RewardError(409, `You already won the ${card.name}.`);
        if (collection.normalizeCollection(eco).cards[card.slug]) throw new RewardError(409, `You already have the ${card.name} card.`);
        if ((user.battlePoints || 0) < price) throw new RewardError(409, `You need ${price - (user.battlePoints || 0)} more BattlePoints for the ${card.name} card.`);
        user.battlePoints -= price;
        const added = collection.addCard(eco, card.slug, 'shop', now);
        saveEconomy(user, eco);
        await user.save({ session, validateModifiedOnly: true });
        return cardResult(user, eco, now, card, 'shop', { added, spent: price, kept });
    });
}

// A card that comes with playing (the animal backed in a fight call, a tournament's champion). Null
// when the animal is unknown; `added` is false when the player had it already.
async function grantCard(userId, slugOrName, from, now = Date.now()) {
    const card = collection.cardFor(slugOrName);
    if (!card || !collection.SOURCES.includes(from)) return null;
    return cardChange(userId, async (user, session, kept) => {
        const eco = normalizeEconomy(user.economy, dayIndex(now));
        if (collection.normalizeCollection(eco, kept).cards[card.slug]) return { card: { slug: card.slug, name: card.name, tier: card.tier }, from, added: false };
        collection.addCard(eco, card.slug, from, now);
        saveEconomy(user, eco);
        await user.save({ session, validateModifiedOnly: true });
        return cardResult(user, eco, now, card, from, { kept });
    });
}

// Every animal a linked player has in the Roblox game joins their binder (lib/roblox-sync.js).
// Returns the cards added; one site event covers them all.
async function syncGameCards(userId, slugs, now = Date.now(), extra = {}) {
    const wanted = [...new Set(slugs)].map((slug) => collection.cardFor(slug)).filter(Boolean);
    if (!wanted.length) return { added: [] };
    let username = null;
    const result = await inUserTransaction(userId, async (user, session) => {
        username = user.username;
        const eco = normalizeEconomy(user.economy, dayIndex(now));
        const kept = await keptFor(user, true, { session, now });
        const added = wanted
            .filter((card) => !kept[card.slug] && collection.addCard(eco, card.slug, 'roblox', now))
            .map((card) => ({ slug: card.slug, name: card.name, tier: card.tier }));
        if (!added.length) return { added };
        saveEconomy(user, eco);
        await user.save({ session, validateModifiedOnly: true });
        return { added, count: collection.collectionSummary(eco, { kept }).count };
    });
    if (result.added.length) {
        const names = result.added.slice(0, 4).map((card) => card.name).join(', ');
        const more = result.added.length > 4 ? ` and ${result.added.length - 4} more` : '';
        try {
            await require('./site-events').recordSiteEvent('roblox_cards', { username, count: result.added.length, cards: `${names}${more}`, level: extra.level || null }, null, userId);
        } catch (error) {
            console.warn('roblox cards notify failed:', error.message);
        }
    }
    return result;
}

function collectionForUser(user, now = Date.now(), kept) {
    const eco = normalizeEconomy(user.economy, dayIndex(now));
    return { wallet: user.battlePoints || 0, ...collection.collectionState(eco, now, kept) };
}

// ---------------------------------------------------------------- reading

// What a player has watched and followed on the Shows pages.
function showsForUser(user, now = Date.now()) {
    const eco = normalizeEconomy(user.economy, dayIndex(now));
    return { watched: eco.watched, follows: eco.follows };
}

function economyForUser(user, now = Date.now(), kept) {
    const eco = normalizeEconomy(user.economy, dayIndex(now));
    return {
        wallet: user.battlePoints || 0,
        progression: buildProgressionPayload(user),
        place: placeOf(user, kept),
        ...(goldOpen(user, kept) && { gold: true }),
        ...economyState(eco, now)
    };
}

// Carry the remaining balance exactly. Level rewards already paid on the first account travel with it.
async function carryProgress(targetId, move, now = Date.now()) {
    return inUserTransaction(targetId, async (user, session) => {
        const source = await move(user, session);
        if (typeof source === 'boolean') return source;
        const action = 'connect_account';
        const sourceId = String(source._id);
        const claimKey = buildRewardClaimKey(sourceId, action, 'once');
        const xp = source.lifetimeXp || source.xp || 0;
        const coins = source.battlePoints || 0;
        await recordClaims(session, user, [{ action, sourceId, claimKey, xp, coins }], now);
        Object.assign(user, combinedProgress(user, source));
        user.battlePoints = (user.battlePoints || 0) + coins;
        // Moving lifetime XP is not a new grant this week.
        if (source.week?.n === weekOf(now)) addWeeklyXp(user, source.week.xp, now);
        await user.save({ session, validateModifiedOnly: true });
        return true;
    });
}

module.exports = {
    carryProgress,
    ton: require('./one-ton')({ RewardError, inUserTransaction, claimGames, buildRewardClaimKey, recordClaims, applyGrant, saveEconomy, payload }),
    RewardError,
    awardUserReward,
    buildRewardClaimKey,
    buyCard,
    buyItem,
    claimChest,
    claimDailyCard,
    claimStarter,
    collectionForUser,
    grantCard,
    syncGameCards,
    claimDaily,
    claimGames,
    claimExtreme,
    claimBeat,
    claimBracket,
    claimMystery,
    keepNext,
    claimNext,
    claimRare,
    claimLion,
    claimPass,
    claimQuest,
    economyForUser,
    pickPlace,
    equipItem,
    normalizeClaimPart,
    showsForUser
};
