import { calendarDay, dayNumber, FIRST_DAY } from './game-day.mjs';

// What a finished party of Don't Wake the Lion pays. The browser shows a guest what is waiting with this, and the server pays with it
// (lib/lion.js, lib/rewards.js). docs/ECONOMY.md has the reasons.
export const LION_PAY = Object.freeze({ coins: 100, xp: 60 }); // for playing to the end, whoever wins
export const MOST_POINTS = 700; // of somebody's animals count: as many BattlePoints, and a tenth of it as XP
export const GAMES = 3; // a day
export const KEPT_DAYS = 7; // a guest has this long to make an account
// What an account keeps: how many games it played and won, and how many of each day were paid.
export const newSave = () => ({ played: 0, won: 0, named: 0, days: {} });

export function payFor({ points }) {
    const own = Math.min(MOST_POINTS, Math.max(0, Math.round(Number(points) || 0)));
    const lines = [{ key: 'finish', coins: LION_PAY.coins }];
    if (own) lines.push({ key: 'points', coins: own });
    return { coins: LION_PAY.coins + own, xp: LION_PAY.xp + Math.round(own / 10), lines };
}
// The games of these that pay: the first ones of each day, by the day they were played. paid: { day: how many already }.
export function dayOf({ at }, now = Date.now()) {
    const played = calendarDay(at * 1000);
    return FIRST_DAY + (played === calendarDay(now) ? dayNumber(now) : played);
}
export function paying(games, paid = {}, now = Date.now()) {
    const had = { ...paid };
    return games.filter((game) => { const day = dayOf(game, now); had[day] = (had[day] || 0) + 1; return had[day] <= GAMES; });
}
