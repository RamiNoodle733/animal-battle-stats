'use strict';

const User = require('./models/User');
const { calendarDay, dayStart } = require('./game-day.mjs');
const { allowance, answer, trialEndDay, accessDay, ACCOUNT } = require('./allowance.mjs');
const { vipSettings, isVip } = require('./vip');
const { validFirst } = require('../astro/src/lib/extreme-diff.mjs');
const pools = require('../data/extreme-diff-fighters.json');

// A shared allowance can also contain themes or One Ton runs.
const extraFlag = save => save?.starts.some(id => id.startsWith('extra-')) ? { startedExtra: true } : {};

// Earlier accounts never had the offer. Keep both timestamps out of ordinary replies.
const FIRST_TRIAL = Date.UTC(2026, 11, 28);
function notice(user, now, enabled) {
    if (!enabled || user.vip?.n || user.vipSerial) return {};
    const made = +new Date(user.createdAt);
    if (!(made >= FIRST_TRIAL)) return {};
    const endDay = trialEndDay(user);
    const ends = dayStart(endDay);
    return dayStart(endDay - 1) < now && now < dayStart(endDay + 2) ? { ends, now } : {};
}

function state(user, now = Date.now()) {
    const used = user.starts?.day === accessDay(user, now) ? user.starts.starts.length : 0;
    const enabled = Boolean(vipSettings());
    return { ...allowance(user, used, now, enabled, isVip(user, now)), ...notice(user, now, enabled), used, ...(used && extraFlag(user.starts)) };
}

async function allowedAnimal(save, round, animal, day) {
    if (!round.startsWith('extra-') || !pools.land.includes(animal)) return false;
    if (save?.day === day && save.animals?.[round]) return save.animals[round] === animal;
    if (validFirst(day, pools, animal)) return true;
    // A weekly choice can be outside the starter deck, but only for the first extra.
    const previous = save?.day === day && save.starts.find(id => id.startsWith('extra-'));
    if (previous && previous !== round) return false;
    const permits = await require('./week-winner').permits([day]);
    return permits(day, animal);
}

// Keep this outside economy so a concurrent reward save cannot replace the day's starts.
async function spend(id, round, day, first, animal) {
    return User.db.transaction(async (session) => {
        const user = await User.findById(id).select('createdAt starts vip vipSerial signupDay gameDay dare').session(session);
        if (!user) return null;
        const now = Date.now();
        const today = accessDay(user, now);
        if (day === calendarDay(now) && day < today) day = today;
        // Only a guest can have started before this account existed. Keep that
        // slot on its original day even if signup crossed midnight.
        const transfer = day === today - 1 && (user.signupDay ?? calendarDay(+user.createdAt)) === today;
        if (!transfer && day !== undefined && day !== today) return { accepted: false, stale: true };
        if (animal !== undefined && !await allowedAnimal(user.starts, round, animal, day ?? today)) return { accepted: false };
        if (transfer) {
            const starts = user.starts?.day === today ? user.starts : { day: today, starts: [] };
            const prior = starts.previous || (user.starts?.day === day && user.starts);
            const guest = answer(null, prior || null, round, dayStart(day), false, false, first, day, animal);
            if (guest.accepted) await User.updateOne({ _id: id }, { $set: { starts: { ...starts, previous: guest.save } } }, { session });
            return { ...state(user, now), accepted: guest.accepted };
        }
        const enabled = Boolean(vipSettings());
        const { save, ...result } = answer(user, user.starts, round, now, enabled, isVip(user, now), first, today, animal);
        // An accepted retry can return the same position. Only count a new, finite allowance slot.
        const fresh = result.accepted && result.left !== null && result.position <= ACCOUNT &&
            !(user.starts?.day === today && user.starts.starts.includes(round));
        if (save) await User.updateOne({ _id: id }, { $set: { starts: save } }, { session });
        return { ...result, ...notice(user, now, enabled), ...extraFlag(save), ...(fresh ? { newSlot: result.position } : {}) };
    });
}

module.exports = { state, spend };
