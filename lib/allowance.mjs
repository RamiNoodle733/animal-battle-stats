import { dayNumber } from './game-day.mjs';

export const GUEST = 1;
export const ACCOUNT = 5;
export const TRIAL_DAYS = 3;

export const OWN_GUEST = 1;
export const OWN_CONNECTION = 150; // a whole school can share one address
export const OWN_ACCOUNT = 3;
export const OWN_DISABLED = 20;
export function makingLimit(user, enabled, active) {
    if (!user) return OWN_GUEST;
    if (!enabled) return OWN_DISABLED;
    return active ? null : OWN_ACCOUNT;
}

// Null means unlimited, including in JSON. The day of creation is day one.
export function allowance(user, used = 0, now = Date.now(), enabled = false, active = false) {
    if (!user) return { left: Math.max(0, GUEST - used) };
    const made = new Date(user.createdAt).getTime();
    if (!enabled || active) return { left: null };
    const days = TRIAL_DAYS - (dayNumber(now) - dayNumber(made));
    return days > 0 ? { left: null, days } : { left: Math.max(0, ACCOUNT - used) };
}

export const counts = (kind) => kind === 'extra' || kind === 'theme';

// Distinct attempts on two devices must not share a slot, even on the same day.
export function startId(kind, day) {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(12));
    return kind + '-' + day + '-' + Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
}

// The first answer owns the slot. Retrying the same request cannot spend it again.
export function answer(user, save, id, now, enabled, active, first) {
    const day = dayNumber(now);
    const starts = save?.day === day ? save.starts : [];
    if (save?.day > day) return { accepted: false };
    const remaining = (used) => allowance(user, used, now, enabled, active);
    if (save?.day === day - 1 && save.starts.includes(id) || save?.previous?.day === day - 1 && save.previous.starts.includes(id))
        return { accepted: false, stale: true };
    const index = starts.indexOf(id);
    if (index < 0 && remaining(starts.length).left === 0)
        return { ...remaining(starts.length), accepted: false };
    const next = index < 0 ? [...starts, id] : starts;
    const answers = save?.day === day ? save.answers || {} : {};
    const recorded = index < 0 && first && next.length <= ACCOUNT ? { ...answers, [id]: first } : answers;
    // Keep yesterday's eligible attempts until a round already in progress can finish.
    const previous = save?.day === day - 1
        ? { day: save.day, starts: save.starts.slice(0, ACCOUNT), answers: save.answers }
        : save?.previous?.day === day - 1 ? save.previous : null;
    return { ...remaining(next.length), accepted: true, used: next.length, position: next.indexOf(id) + 1,
        save: { day, starts: next, answers: recorded, ...(previous && { previous }) } };
}
