'use strict';

const User = require('./models/User');
const { calendarDay, dayStart } = require('./game-day.mjs');
const { allowance, answer, trialEndDay, accessDay } = require('./allowance.mjs');
const { vipSettings, isVip } = require('./vip');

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

// Keep this outside economy so a concurrent reward save cannot replace the day's starts.
async function spend(id, round, day, first) {
    return User.db.transaction(async (session) => {
        const user = await User.findById(id).select('createdAt starts vip vipSerial signupDay gameDay').session(session);
        if (!user) return null;
        const now = Date.now();
        const today = accessDay(user, now);
        if (day === calendarDay(now) && day < today) day = today;
        // Only a guest can have started before this account existed. Keep that
        // slot on its original day even if signup crossed midnight.
        if (day === today - 1 && (user.signupDay ?? calendarDay(+user.createdAt)) === today) {
            const starts = user.starts?.day === today ? user.starts : { day: today, starts: [] };
            const prior = starts.previous || (user.starts?.day === day && user.starts);
            const guest = answer(null, prior || null, round, dayStart(day), false, false, first, day);
            if (guest.accepted) await User.updateOne({ _id: id }, { $set: { starts: { ...starts, previous: guest.save } } }, { session });
            return { ...state(user, now), accepted: guest.accepted };
        }
        if (day !== undefined && day !== today) return { accepted: false, stale: true };
        const enabled = Boolean(vipSettings());
        const { save, ...result } = answer(user, user.starts, round, now, enabled, isVip(user, now), first);
        if (save) await User.updateOne({ _id: id }, { $set: { starts: save } }, { session });
        return { ...result, ...notice(user, now, enabled), ...extraFlag(save) };
    });
}

module.exports = { state, spend };
