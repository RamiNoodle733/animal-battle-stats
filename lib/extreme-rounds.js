'use strict';

const Round = require('./models/ExtremeRound');
const User = require('./models/User');
const { dayNumber, loadFighters, replayRow } = require('./extreme');
const { KEPT_DAYS, unpackGrades } = require('./extreme-pay.mjs');
const { addUp, rowKey } = require('./extreme-record.mjs');
const { weekOf, weekStart, weekEnd } = require('../astro/src/lib/week.mjs');

const BATCH = 60;
const PER_DAY = 300;

function verify(sent, days, fighters, today) {
    const scores = new Map(days.map(([d, s]) => [d, s]));
    const rows = new Map();
    const refused = new Set();
    for (const item of sent) {
        const { d, r, p } = item || {};
        if (!Number.isSafeInteger(d) || !(r === null || Number.isSafeInteger(r))) continue;
        const key = rowKey({ d, r });
        if (rows.has(key)) continue;
        const eligible = d <= today && (r === null ? scores.has(d) : d > today - KEPT_DAYS);
        const row = eligible && replayRow({ d, r, p }, fighters);
        if (row && (r !== null || scores.get(d) === row.s)) {
            rows.set(key, row);
            refused.delete(key);
        } else refused.add(key);
    }
    return { rows, refused };
}

async function store(u, rows, invalid) {
    const dates = [...new Set([...rows.values()].filter(row => row.r !== null).map(row => row.d))];
    for (let attempt = 0; ; attempt++) {
        const refused = new Set(invalid);
        const prior = dates.length ? await Round.find({ u, d: { $in: dates }, slot: { $gt: 0 } }, { d: 1, slot: 1 }).lean() : [];
        const known = new Set(prior.map(row => row._id));
        const last = new Map();
        for (const { d, slot } of prior) last.set(d, Math.max(slot, last.get(d) || 0));
        const ops = [];
        const kept = [];
        for (const [key, row] of rows) {
            const _id = `${u}:${key}`;
            if (!known.has(_id)) {
                const slot = row.r === null ? 0 : (last.get(row.d) || 0) + 1;
                if (slot > PER_DAY) { refused.add(key); continue; }
                if (slot) last.set(row.d, slot);
                const doc = { ...row, u, slot, at: new Date() };
                ops.push({ updateOne: { filter: { _id }, update: { $setOnInsert: doc }, upsert: true } });
            }
            kept.push(key);
        }
        try {
            if (ops.length) await Round.bulkWrite(ops, { ordered: false });
            return { kept, refused: [...refused] };
        } catch (error) {
            // Another request claimed a slot. Read its rows before allocating again.
            if (error.code !== 11000 || attempt >= 3) throw error;
        }
    }
}

async function saveRecord(user, sent) {
    await Round.init();
    const { rows, refused } = verify(sent, user.economy?.extreme?.days || [], await loadFighters(), dayNumber(Date.now()));
    const result = await store(user._id, rows, refused);
    if (rows.size && !await User.exists({ _id: user._id })) {
        await Round.deleteMany({ u: user._id });
        return null;
    }
    return result;
}

function summarize(rows, economy, own = true, today = dayNumber(Date.now())) {
    const { days = [], wins = {}, game, top = 0 } = economy?.extreme || {};
    const counts = { ...wins };
    // As on the profile, today's daily answers stay private until tomorrow.
    if (!own) {
        const grades = unpackGrades(days.find(([d]) => d === today)?.[2]);
        if (game?.day === today) game.picks.forEach((slug, i) => {
            if (slug && counts[slug] && ['extreme', 'high', 'mid', 'low', 'no'].includes(grades[i])) counts[slug]--;
        });
        rows = rows.map(row => row.d === today && row.r === null ? { ...row, p: null } : row);
    }
    return addUp(rows, { days, wins: counts, top: Math.max(top, economy?.rounds?.top || 0) });
}

async function weekPlace(rows, now) {
    const n = weekOf(now);
    if (n < 1) return null;
    const start = dayNumber(weekStart(n));
    const end = dayNumber(weekEnd(n));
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
    return { ...summarize(rows, user.economy, own, dayNumber(now)), week: await weekPlace(rows, now) };
}

module.exports = { BATCH, PER_DAY, verify, store, saveRecord, readRecord, summarize };
