import { dayNumber, calendarDay, utcDay, startAt, forward } from './game-day.mjs';

export const GUEST = 1;
export const ACCOUNT = 5;
export const DARE = true;
export const FRIENDS = 2;
export const GIFT = 3;
export const TRIAL_DAYS = 3;
export const LOCAL_TRIALS = Date.UTC(2026, 11, 29, 10, 30);

export const OWN_GUEST = 1;
export const OWN_CONNECTION = 150; // a whole school can share one address
export const OWN_ACCOUNT = 3;
export const OWN_DISABLED = 20;
export function makingLimit(user, enabled, active) {
    if (!user) return OWN_GUEST;
    if (!enabled) return OWN_DISABLED;
    return active ? null : OWN_ACCOUNT;
}

// Existing accounts keep at least the old UTC cutoff, rounded up to a local
// midnight. New accounts keep the date of signup even when they travel.
export function trialEndDay(user) {
    const made = +new Date(user.createdAt);
    if (Number.isInteger(user.signupDay)) return user.signupDay + TRIAL_DAYS;
    // Provider callbacks don't carry a browser header. Use the local date
    // from the first app request, with the old guarantee only at migration.
    if (made >= LOCAL_TRIALS) return calendarDay(made) + TRIAL_DAYS;
    const old = startAt(utcDay(made) + TRIAL_DAYS, 0);
    const local = calendarDay(made) + TRIAL_DAYS;
    return Math.max(local, calendarDay(old - 1) + 1);
}

export function accessDay(user, now, save = user?.starts) {
    return forward(dayNumber(now), Math.max(user?.gameDay ?? -Infinity, save?.day ?? -Infinity), now);
}

// Null means unlimited, including in JSON. The day of creation is day one.
export function allowance(user, used = 0, now = Date.now(), enabled = false, active = false) {
    if (!user) return { left: Math.max(0, GUEST - used) };
    if (!enabled || active) return { left: null };
    const day = accessDay(user, now);
    const days = Math.min(TRIAL_DAYS, trialEndDay(user) - day);
    if (days > 0) return { left: null, days };
    const bonus = DARE && user.dare?.day === day ? user.dare : null;
    return { left: Math.max(0, ACCOUNT + (bonus?.friends || 0) * GIFT - used), ...(bonus && { dare: bonus }) };
}

export const counts = (kind) => kind === 'extra' || kind === 'theme';

// Distinct attempts on two devices must not share a slot, even on the same day.
export function startId(kind, day) {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(12));
    return kind + '-' + day + '-' + Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
}

// The first answer owns the slot. Retrying the same request cannot spend it again.
export function answer(user, save, id, now, enabled, active, first, day = accessDay(user, now, save), animal) {
    if (save?.day > day) return { left: 0, accepted: false, stale: true };
    const starts = save?.day === day ? save.starts : [];
    const remaining = (used) => allowance(user, used, now, enabled, active);
    if (save?.day === day - 1 && save.starts.includes(id) || save?.previous?.day === day - 1 && save.previous.starts.includes(id))
        return { accepted: false, stale: true };
    const index = starts.indexOf(id);
    if (index < 0 && remaining(starts.length).left === 0)
        return { ...remaining(starts.length), accepted: false };
    const next = index < 0 ? [...starts, id] : starts;
    const answers = save?.day === day ? save.answers || {} : {};
    const recorded = index < 0 && first && next.length <= ACCOUNT ? { ...answers, [id]: first } : answers;
    // A retry can never change the opponent, including a retry without an animal from an old page.
    const prior = save?.day === day ? save.animals : undefined;
    const animals = index < 0 && animal ? { ...prior, [id]: animal } : prior;
    // Keep yesterday's eligible attempts until a round already in progress can finish.
    const previous = save?.day === day - 1
        ? { day: save.day, starts: save.starts.slice(0, ACCOUNT), answers: save.answers, ...(save.animals && { animals: save.animals }) }
        : save?.previous?.day === day - 1 ? save.previous : null;
    return { ...remaining(next.length), accepted: true, used: next.length, position: next.indexOf(id) + 1,
        save: { day, starts: next, answers: recorded, ...(animals && { animals }), ...(previous && { previous }) } };
}
