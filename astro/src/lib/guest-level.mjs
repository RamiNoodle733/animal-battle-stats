// The level a guest has reached: what an account would have the moment it is made. All daily games, extra rounds and the
// picks on Versus, Vote and in a tournament wait on this device until then, and all of it is paid at once.
import { FINISH } from '../../../lib/extreme-pay.mjs';
import { ROUNDS, dayNumber, onThisDevice } from './extreme-diff-day.mjs';

// A guest's votes (scripts/votes.js): { kind: 'rank', name, type } or { kind: 'fight', a, b, pick }, both with `at`.
export const PENDING = 'abs-pending-votes';
export const PENDING_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
export function readPending(now = Date.now()) {
    try {
        const list = JSON.parse(globalThis.localStorage.getItem(PENDING) || '[]');
        return Array.isArray(list) ? list.filter((vote) => now - (vote.at || 0) < PENDING_MAX_AGE) : [];
    } catch {
        return [];
    }
}

// What a pick pays (ACTIONS.matchup_call in lib/economy.js) and the XP from one level to the next (lib/xpSystem.js). The server
// has the last word on both; test/guest-level.test.js compares them.
export const PICK = Object.freeze({ coins: 25, xp: 10, cap: 25 });
export const step = (level) => Math.max(25, Math.round((25 + 1.75 * (level - 1) + 0.01 * (level - 1) ** 2) / 5) * 5);

export function levelOf(xp) {
    let level = 1;
    for (let left = xp; level < 100 && left >= step(level); level += 1) left -= step(level);
    return level;
}

// Always show two different frames, even below the first price or above the last.
export function guestFrames(items, coins) {
    const frames = [...items].filter(item => item.kind === 'frame' && item.price).sort((a, b) => a.price - b.price);
    const best = Math.max(0, frames.filter(item => item.price <= coins).length - 1);
    return [frames[best], frames[best + 1] || frames[best - 1]].map(({ id, name, price }) => ({
        id, name,
        label: price <= coins ? 'You can have this one'
            : coins ? (price - coins).toLocaleString('en-US') + ' to go' : price.toLocaleString('en-US') + ' BP'
    }));
}

export function firstFrameGoal(price) {
    const score = Math.max(0, price - FINISH.coins);
    return `Score ${score} in today’s ${ROUNDS} fights and your first frame is yours.`;
}

export function guestLevel(now = Date.now(), other = {}) {
    const { coins, xp } = onThisDevice(dayNumber(now));
    const picks = Math.min(PICK.cap, readPending(now).filter(({ kind }) => kind === 'fight').length);
    const sum = { coins: coins + picks * PICK.coins + (other.coins || 0), xp: xp + picks * PICK.xp + (other.xp || 0) };
    return { ...sum, level: levelOf(sum.xp) };
}
