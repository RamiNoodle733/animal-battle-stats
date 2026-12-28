// The words for how many finished today's Extreme Diff and where you stand on today's leaderboard, which only has accounts
// on it (lib/world.js). A guest hears which place their score would get.
import { count, say, tongue } from './tongue.mjs';

// It says "on the site", not "in the world": since December 23, 2026 people can also play inside Reddit posts, and those
// aren't counted here.
// The first day that was counted from its first minute. Before it a place would leave people out, so none is shown.
export const FIRST_DAY = 2;
// With this many people, a place past the hundredth says less than how many of them you beat.
export const SHARE_FROM = 1000;
const PLACES = 100;

export function nth(number) {
    const [tens, ones] = [number % 100, number % 10];
    return `${count(number)}${tens > 10 && tens < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[ones] || 'th'}`;
}
// Rounded down, so nobody is told they beat more people than they did.
const beaten = ({ players, mine }) => (players >= SHARE_FROM && mine.place > PLACES ? Math.floor((100 * mine.below) / players) : 0);

// Before playing: two short lines.
export function startWords({ finished, players = finished, best }) {
    return [finished ? say('{n} people on the site have finished today.', { n: count(finished) }) : say('Nobody on the site has finished today yet.'),
        players ? say('The score to beat is {n}.', { n: best }) : say('Number 1 is still free.')];
}

// After playing: the place, and what it is a place among. `before`: how many were ahead when they last looked.
export function placeWords(world, before = null) {
    const { mine, players = world.finished } = world;
    const ahead = mine.place - 1;
    const passed = before === null ? 0 : Math.max(0, ahead - before);
    const share = beaten(world);
    const [n, at, english] = [count(players), count(mine.place), tongue() === 'en'];
    const place = share ? say('You beat {n}% of today’s leaderboard', { n: share })
        : mine.guest ? english ? `${nth(mine.place)} place is yours` : say('Place {n} is yours', { n: at })
        : english ? `${mine.staff ? 'You’d be ' : ''}${nth(mine.place)} on today’s leaderboard` : say('Place {n} on today’s leaderboard', { n: at });
    const among = mine.staff ? `${say('of {n} players so far', { n })}. Staff don’t count`
        : mine.guest ? say('Make a free account to get on the list.')
        : passed ? say('{passed} players passed you. {n} players so far', { passed: count(passed), n })
        : players === 1 ? say('and the only one so far') : say('of {n} players so far', { n });
    return [place, among];
}

// A guest who taps "Sign up" reads the same place on the next page. Only for this score on this day.
export function keepSpot({ day, score, words }, store) {
    try { (store || globalThis.sessionStorage).setItem('abs-spot', JSON.stringify({ day, score, words })); } catch { /* storage is blocked */ }
}
export function spotOf(day, score, store) {
    try {
        const spot = JSON.parse((store || globalThis.sessionStorage).getItem('abs-spot'));
        return spot && spot.day === day && spot.score === score && typeof spot.words === 'string' ? spot.words.slice(0, 80) : '';
    } catch { return ''; }
}

// The first line of what gets shared, or nothing for staff and for anyone who isn't counted.
export function shareWords(world) {
    if (!world?.mine || world.mine.staff) return '';
    const [share, { place, guest }] = [beaten(world), world.mine];
    return share ? say('I beat {n}% of today’s leaderboard', { n: share })
        : tongue() === 'en' ? `${guest ? 'Good for ' : ''}${nth(place)} on today’s Animal Battle Stats leaderboard`
        : say(guest ? 'Good for place {n} on today’s Animal Battle Stats leaderboard' : 'Place {n} on today’s Animal Battle Stats leaderboard', { n: count(place) });
}
