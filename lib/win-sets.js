'use strict';

const { WIN_KEEP, SETS, setsDone, complete, has } = require('../astro/src/lib/win-keep.mjs');
const { dayNumber, utcDay } = require('./game-day.mjs');
const { addUp } = require('./extreme-record.mjs');

// A visitor's midnight says nothing about the player. Until their next visit
// advances gameDay, a daily round is safe once midnight has passed everywhere.
// And whoever looks from further west still has that day to play.
function publicDay(user, now = Date.now()) {
    const ended = utcDay(now - 12 * 3600000);
    return Math.min(dayNumber(now), Math.max(ended, Number.isSafeInteger(user.gameDay) ? user.gameDay : ended));
}

const shareable = (row, today) => row.r === null ? row.d < today : row.r >= 0;
const earnedSets = user => Array.isArray(user?.economy?.extreme?.sets) ? user.economy.extreme.sets : [];

// Only rounds with close wins are needed for the binder. Leave the original
// picks (including the automatic-pick mask) to the same tally as the game.
async function wins(user, session) {
    const Round = require('./models/ExtremeRound');
    const query = Round.find({ u: user._id, x: { $gt: 0 } }, { _id: 0, d: 1, r: 1, p: 1, o: 1, g: 1, h: 1, z: 1, s: 1 });
    if (session) query.session(session);
    return query.sort({ d: 1, slot: 1 }).lean();
}

async function keptFor(user, own, { now = Date.now(), session } = {}) {
    if (!WIN_KEEP) return {};
    const rows = await wins(user, session);
    const today = publicDay(user, now);
    const { kept } = addUp(own ? rows : rows.filter(row => shareable(row, today)));
    return Object.fromEntries(Object.entries(kept).filter(([slug]) => has(kept, slug)));
}

// On the owner's GET reuse the rows already read. After a save read back
// accepted rounds only, never the request body or a partial batch.
// Only a note for the lists: if it can't be written, the next visit writes it.
async function saveSets(user, rows, now = Date.now()) {
    if (!WIN_KEEP) return;
    const known = earnedSets(user);
    if (SETS.every(set => known.includes(set.id))) return;
    try {
        const today = dayNumber(now);
        const kept = addUp((rows || await wins(user)).filter(row => shareable(row, today))).kept;
        const earned = setsDone(kept).filter(id => !known.includes(id));
        // Before an account's first daily there's no save to write into. Making one here would
        // look like a first payment and lose the older days a device still has to bring.
        if (earned.length) await require('./models/User').updateOne({ _id: user._id, 'economy.extreme.days.0': { $exists: true } },
            { $addToSet: { 'economy.extreme.sets': { $each: earned } } }, { timestamps: false });
    } catch (error) {
        console.warn('A finished set was not noted yet:', error.message);
    }
}

function setMark(user, kept) {
    if (!WIN_KEEP) return {};
    const sets = earnedSets(user);
    const set = SETS.findLast(item => sets.includes(item.id) || (kept && complete(item, kept)));
    return set ? { set: set.id } : {};
}

// The owner can try on gold immediately. Public views only use the saved note.
function goldOpen(user, kept) {
    return WIN_KEEP && (earnedSets(user).includes('bears') || complete(SETS[0], kept));
}

module.exports = { publicDay, shareable, keptFor, saveSets, setMark, goldOpen };
