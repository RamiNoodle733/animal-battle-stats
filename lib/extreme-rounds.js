'use strict';

const mongoose = require('mongoose');
const Round = require('./models/ExtremeRound');
const RewardClaim = require('./models/RewardClaim');
const User = require('./models/User');
const { dayNumber, loadFighters, replayRow } = require('./extreme');
const { validFirst } = require('../astro/src/lib/extreme-diff.mjs');
const pools = require('../data/extreme-diff-fighters.json');
const { KEPT_DAYS, panicField, unpackGrades } = require('./extreme-pay.mjs');
const { addUp, rowKey } = require('./extreme-record.mjs');
const { HELD } = require('../astro/src/lib/held.mjs');
const { weekOf, firstDayOfWeek } = require('../astro/src/lib/week.mjs');

const BATCH = 60;
const PER_DAY = 300;
// Extra rounds are paid since December 25, 2026, their fights are kept since December 27. The receipts still say which ones there were.
const KEPT_SINCE = Date.UTC(2026, 11, 28);
const notes = require('../data/record-notes.json');
const numberOf = ({ sourceId }) => Number(String(sourceId).split(':')[1]);

function verify(sent, days, fighters, today, permits = () => false) {
    const scores = new Map(days.map(([d, s]) => [d, s]));
    const rows = new Map();
    const refused = new Set();
    for (const item of sent) {
        const { d, r, p, animal, z } = item || {};
        if (!Number.isSafeInteger(d) || !(r === null || Number.isSafeInteger(r))) continue;
        const key = rowKey({ d, r });
        if (rows.has(key)) continue;
        const eligible = d <= today && (r === null ? scores.has(d) : d > today - KEPT_DAYS);
        const row = eligible && (animal === undefined || (r !== null && (validFirst(d, pools, animal) || permits(d, animal)))) &&
            replayRow({ d, r, p, animal, z }, fighters);
        if (row && (r !== null || scores.get(d) === row.s)) {
            rows.set(key, row);
            refused.delete(key);
        } else refused.add(key);
    }
    return { rows, refused };
}

async function store(u, rows, invalid, inserted) {
    const extras = [...rows.values()].filter(row => row.r !== null);
    const dates = [...new Set(extras.map(row => row.d))];
    const numbers = extras.map(row => row.r);
    for (let attempt = 0; ; attempt++) {
        const refused = new Set(invalid);
        const prior = dates.length ? await Round.find({ u, slot: { $gt: 0 }, $or: [{ d: { $in: dates } }, { r: { $in: numbers } }] }, { d: 1, r: 1, p: 1, slot: 1 }).lean() : [];
        // A round that was played before midnight and paid after it comes twice, with two days.
        const again = row => row.r !== null && prior.some(old => old.r === row.r && old.p.join() === row.p.join());
        const known = new Set(prior.map(row => row._id));
        const last = new Map();
        for (const { d, slot } of prior) last.set(d, Math.max(slot, last.get(d) || 0));
        const ops = [];
        const kept = [];
        for (const [key, row] of rows) {
            const _id = `${u}:${key}`;
            if (!known.has(_id) && !again(row)) {
                const slot = row.r === null ? 0 : (last.get(row.d) || 0) + 1;
                if (slot > PER_DAY) { refused.add(key); continue; }
                if (slot) last.set(row.d, slot);
                const doc = { ...row, u, slot, at: new Date() };
                ops.push({ updateOne: { filter: { _id }, update: { $setOnInsert: doc }, upsert: true } });
            }
            kept.push(key);
        }
        // An unordered write can insert some rows before another request wins a slot.
        const note = result => {
            if (inserted) for (const index of Object.keys(result?.upsertedIds || {})) {
                const row = ops[index]?.updateOne.update.$setOnInsert;
                if (row?.x && row.r !== null) inserted.push(row);
            }
        };
        try {
            if (ops.length) note(await Round.bulkWrite(ops, { ordered: false }));
            return { kept, refused: [...refused] };
        } catch (error) {
            // Another request claimed a slot. Read its rows before allocating again.
            if (error.code !== 11000 || attempt >= 3) throw error;
            note(error.result);
        }
    }
}

async function saveRecord(user, sent) {
    await require('./indexes').waitForIndexes(Round);
    const permits = await require('./week-winner').permits(sent.filter(item => item?.animal !== undefined).map(item => item.d));
    const { rows, refused } = verify(sent, user.economy?.extreme?.days || [], await loadFighters(), dayNumber(Date.now()), permits);
    const inserted = [];
    const result = await store(user._id, rows, refused, HELD && inserted);
    if (rows.size && !await User.exists({ _id: user._id })) {
        await Round.deleteMany({ u: user._id });
        return null;
    }
    if (inserted.length) Promise.resolve().then(() => require('./held').afterSave(inserted))
        .catch(() => { /* A read can rebuild the month. Never hold up or fail this save. */ });
    if (result.kept.length) await require('./win-sets').saveSets(user);
    return result;
}

// What a payment has just checked is kept in the same request, so a closed page can't lose it. The browser retries unconfirmed rows.
async function keepPlayed(userId, games, rounds, now = Date.now(), player) {
    if (mongoose.connection.readyState !== 1) return null;
    const today = dayNumber(now);
    const user = player || await User.findById(userId).select('economy.extreme.days economy.extreme.sets').lean();
    const sent = [
        ...games.map(({ day, picks, z }) => ({ d: day, r: null, p: picks, z })),
        ...rounds.map(({ round, picks, animal, startedDay, z }) => ({ d: startedDay ?? today, r: round, p: picks, animal, z }))
    ];
    return user && sent.length ? saveRecord(user, sent) : null;
}

// The extra rounds from before: how many, and what the notes say about their fights.
async function earlyRounds(u, rows) {
    const receipts = await RewardClaim.find({ userId: u, action: 'extreme_round', appliedAt: { $lt: new Date(KEPT_SINCE) } }, { _id: 0, sourceId: 1 }).lean();
    const kept = new Set(rows.map(row => row.r));
    const rounds = receipts.filter(receipt => !kept.has(numberOf(receipt))).length;
    return rounds ? { rounds, extreme: notes[u]?.extreme || 0 } : null;
}

// Paid extra rounds of the last two days, and how many of them are on their player's stats page. Numbers only, for the check after a release.
async function countKept(now = Date.now()) {
    const receipts = await RewardClaim.find({ action: 'extreme_round', appliedAt: { $gte: new Date(Math.max(KEPT_SINCE, now - 2 * 86400000)), $lt: new Date(now - 600000) } }, { userId: 1, sourceId: 1 }).lean();
    const rows = receipts.length ? await Round.find({ u: { $in: receipts.map(one => one.userId) }, r: { $in: receipts.map(numberOf) } }, { u: 1, r: 1 }).lean() : [];
    const kept = new Set(rows.map(({ u, r }) => u + ':' + r));
    return { paid: receipts.length, kept: receipts.filter(one => kept.has(one.userId + ':' + numberOf(one))).length };
}

function summarize(rows, economy, own = true, today = dayNumber(Date.now()), early = null) {
    const { days = [], wins = {}, game, top = 0 } = economy?.extreme || {};
    const counts = { ...wins };
    // As on the profile, today's daily answers stay private until tomorrow.
    if (!own) {
        rows = rows.filter(row => row.r === null || row.r >= 0);
        const grades = unpackGrades(days.find(([d]) => d === game?.day)?.[2]);
        if (game?.day >= today) game.picks.forEach((slug, i) => {
            if (slug && counts[slug] && ['extreme', 'high', 'mid', 'low', 'no'].includes(grades[i])) counts[slug]--;
        });
        rows = rows.map(row => row.d >= today && row.r === null ? { ...row, p: null, o: null } : row);
    }
    return addUp(rows, { days, wins: counts, top: Math.max(top, economy?.rounds?.top || 0), early });
}

async function weekPlace(rows, now) {
    const n = weekOf(now);
    if (n < 1) return null;
    const start = firstDayOfWeek(n);
    const end = firstDayOfWeek(n + 1);
    const extreme = rows.reduce((sum, row) => sum + (row.r === null && row.d >= start && row.d < end ? row.x || 0 : 0), 0);
    if (!extreme) return null;
    const [ahead] = await Round.aggregate([
        { $match: { r: null, d: { $gte: start, $lt: end }, x: { $gt: 0 } } },
        { $group: { _id: '$u', total: { $sum: '$x' } } },
        { $match: { total: { $gt: extreme } } },
        { $count: 'accounts' }
    ]);
    return { extreme, place: 1 + (ahead?.accounts || 0) };
}

async function readRecord(user, own, now = Date.now()) {
    const rows = await Round.find({ u: user._id }, { _id: 0, u: 0, at: 0, slot: 0 }).sort({ d: 1, at: 1, slot: 1 }).lean();
    if (own) await require('./win-sets').saveSets(user, rows, now);
    const early = await earlyRounds(user._id, rows);
    const today = dayNumber(now);
    // Older account saves only carry the picks. Restore their mask from the
    // verified round on another device, for the owner alone.
    const daily = own && rows.find(row => row.r === null && row.d === today);
    const { z } = panicField(daily?.z);
    return { ...summarize(rows, user.economy, own, today, early), ...(z && { today: { d: today, z } }), week: await weekPlace(rows, now) };
}

module.exports = { BATCH, KEPT_SINCE, PER_DAY, verify, store, saveRecord, readRecord, summarize, keepPlayed, countKept };
