// The days on a player's profile: rows of seven, Day 1 to Day 7 and so on, because a new day of Extreme Diff
// starts at 6 PM in one place and at midnight in another. The page (scripts/profile.js) and the shared
// picture (server/player-card.js) both draw it from here.
import { nextStreak, unpackGrades } from '../../../lib/extreme-pay.mjs';

const WEEKS = 5;

// How tall a fight's bar stands: the closer the win, the taller.
export const BARS = Object.freeze({ extreme: 1, high: 0.82, mid: 0.6, low: 0.38, no: 0.2, draw: 0.1, loss: 0.1, none: 0.1 });

// days: [[day, score, letters]], oldest first, as lib/player-profile.js sends them. streak: how long it is today.
// Gives up to five rows, oldest first. Each day has a state:
//   played   a finished game
//   today    still to play
//   saved    missed, but the shield kept the streak
//   missed   not played
//   closed   before their first game, or still ahead
// run: part of the streak they are on. link: so is the day after it.
export function weeksOf(days, today, streak = 0, calendar = days.map(([day]) => day)) {
    const games = new Map(days.map(([day, score, letters]) => [day, { score, grades: unpackGrades(letters) }]));
    const saved = new Set();
    let save = {};
    for (const day of calendar) {
        if (!games.has(day)) games.set(day, { daily: true });
        const next = nextStreak(save, day);
        if (next.shielded) saved.add(day - 1);
        save = { last: day, streak: next.streak, shield: next.shield };
    }
    // Yesterday missed with the shield still ready: playing today keeps the streak.
    if (streak && save.last === today - 2) saved.add(today - 1);
    const first = calendar[0] ?? today;
    const runFrom = streak && calendar.length ? calendar.at(-Math.min(streak, calendar.length)) : null;
    const inRun = (day) => streak > 0 && runFrom !== null && day >= runFrom && day <= Math.max(save.last, today - 1);
    const week = (day) => Math.floor(day / 7);
    const rows = [];
    for (let row = Math.max(week(first), week(today) - WEEKS + 1); row <= week(today); row += 1) {
        rows.push(Array.from({ length: 7 }, (_, index) => {
            const day = row * 7 + index;
            const game = games.get(day);
            const state = game ? 'played' : day === today ? 'today' : saved.has(day) ? 'saved' : day > first && day < today ? 'missed' : 'closed';
            return { day, state, ...game, run: inRun(day), link: inRun(day) && inRun(day + 1) };
        }));
    }
    return rows;
}
