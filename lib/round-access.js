'use strict';

const User = require('./models/User');
const { dayNumber, dayStart } = require('./game-day.mjs');
const { allowance, answer } = require('./allowance.mjs');
const { vipSettings, isVip } = require('./vip');

// A shared allowance can also contain themes or One Ton runs.
const extraFlag = save => save?.starts.some(id => id.startsWith('extra-')) ? { startedExtra: true } : {};

function state(user, now = Date.now()) {
    const used = user.starts?.day === dayNumber(now) ? user.starts.starts.length : 0;
    return { ...allowance(user, used, now, Boolean(vipSettings()), isVip(user, now)), used, ...(used && extraFlag(user.starts)) };
}

// Keep this outside economy so a concurrent reward save cannot replace the day's starts.
async function spend(id, round, day, first) {
    return User.db.transaction(async (session) => {
        const user = await User.findById(id).select('createdAt starts vip').session(session);
        if (!user) return null;
        const now = Date.now();
        const today = dayNumber(now);
        // Only a guest can have started before this account existed. Keep that
        // slot on its original day even if signup crossed midnight.
        if (day === today - 1 && dayNumber(+user.createdAt) === today) {
            const starts = user.starts?.day === today ? user.starts : { day: today, starts: [] };
            const prior = starts.previous || (user.starts?.day === day && user.starts);
            const guest = answer(null, prior || null, round, dayStart(day), false, false, first);
            if (guest.accepted) await User.updateOne({ _id: id }, { $set: { starts: { ...starts, previous: guest.save } } }, { session });
            return { ...state(user, now), accepted: guest.accepted };
        }
        if (day !== undefined && day !== today) return { accepted: false, stale: true };
        const { save, ...result } = answer(user, user.starts, round, now, Boolean(vipSettings()), isVip(user, now), first);
        if (save) await User.updateOne({ _id: id }, { $set: { starts: save } }, { session });
        return { ...result, ...extraFlag(save) };
    });
}

module.exports = { state, spend };
