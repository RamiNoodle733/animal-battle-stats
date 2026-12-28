import { dayIndex } from '../../../lib/game-day.mjs';
// Device stats stay here. Only waiting picks travel. If they cover less than
// the device run, the account's own streak after replay is the one that wins.
const KEY = 'abs-calls';
const count = n => Number.isSafeInteger(n) && n >= 0;

export function readCalls() {
    try {
        const raw = globalThis.localStorage.getItem(KEY);
        if (raw === null) return { calls: 0, right: 0, best: 0, streak: 0, pairs: [] };
        const record = JSON.parse(raw);
        const { calls, right, best, streak, pairs, day } = record;
        if ([calls, right, best, streak, day].every(count) && streak <= best && best <= right && right <= calls &&
            Array.isArray(pairs) && pairs.length <= calls && pairs.every(pair => typeof pair === 'string')) return record;
    } catch { /* No usable record. */ }
    return null;
}

export function recordCall(a, b, correct, now = Date.now()) {
    const record = readCalls();
    if (!record) return null;
    const day = Math.max(dayIndex(now), record.day || 0);
    const key = [a, b].sort().join('|');
    if (record.day !== day) record.pairs = [];
    if (record.pairs.includes(key)) return { duplicate: true };
    record.day = day;
    record.pairs.push(key);
    const previous = record.streak;
    record.calls++;
    if (correct) record.right++;
    record.streak = correct ? previous + 1 : 0;
    const newBest = record.streak > record.best;
    if (newBest) record.best = record.streak;
    try {
        globalThis.localStorage.setItem(KEY, JSON.stringify(record));
        return { previous, newBest, streak: record.streak, best: record.best, number: record.calls, correct };
    } catch { return null; }
}

// Only Compare marks the actual pick in the queue with its device call number.
// A replacement (including a tournament pick), expiry or a gap breaks the proof.
export function keepReason(signUp, record, picks) {
    if (!signUp) return 'Log in or make a free account to keep them.';
    const n = record?.streak;
    if (n >= 3 && picks.length >= n &&
        (picks.length === n || picks.at(-n - 1).correct === false) &&
        picks.slice(-n).every((pick, i) => pick.correct === true && pick.number === record.calls - n + i + 1)) {
        return `Make a free account to keep them, and your streak of ${n}.`;
    }
    return 'Make a free account to keep them.';
}

export function callWords({ winner, correct }, run, fan, side) {
    if (!correct) {
        if (!(run?.previous >= 2)) return `${winner} won this one.`;
        const best = run.best === run.previous ? "That's your best so far." : `Your best is ${run.best}.`;
        return `${winner} won. Your streak ends at ${run.previous}. ${best}`;
    }
    if (!run?.streak) return 'You called it!';
    const best = run.newBest && run.streak >= 3 ? " That's your best." : '';
    const lead = run.streak > 1 ? `You called it! ${run.streak} right in a row.${best}` : `You called it! ${winner} won.`;
    const share = side === 'a' ? fan?.animal1Percentage : fan?.animal2Percentage;
    if (fan?.totalVotes >= 20 && count(share) && share <= 30) return `${lead} Only ${share}% of fans called that.`;
    return run.best > run.streak ? `${lead} Your best is ${run.best}.` : lead;
}
