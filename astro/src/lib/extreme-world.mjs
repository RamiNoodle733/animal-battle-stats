// The words for how many finished today's Extreme Diff and where you stand among them (lib/world.js counts them).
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
const beaten = ({ finished, mine }) => (finished >= SHARE_FROM && mine.place > PLACES ? Math.floor((100 * mine.below) / finished) : 0);

// Before playing: two short lines.
export function startWords({ finished, best }) {
    if (!finished) return [say('Nobody on the site has finished today yet.'), say('Finish now and you’re number 1.')];
    return [say('{n} people on the site have finished today.', { n: count(finished) }), say('The best is {n}.', { n: best })];
}

// After playing: the place, and what it is a place among. `before`: how many were ahead when they last looked.
export function placeWords(world, before = null) {
    const { finished, mine } = world;
    const ahead = mine.place - 1;
    const passed = before === null ? 0 : Math.max(0, ahead - before);
    const share = beaten(world);
    const n = count(finished);
    const place = share ? say('You beat {n}% of today’s players', { n: share })
        : tongue() === 'en' ? `${mine.staff ? 'You’d be ' : ''}${nth(mine.place)} on the site ${passed ? 'now' : 'today'}`
        : say(passed ? 'Place {n} on the site now' : 'Place {n} on the site today', { n: count(mine.place) });
    const among = mine.staff ? `${say('of {n} people so far', { n })}. Staff don’t count`
        : passed ? say('{passed} people passed you. {n} people so far', { passed: count(passed), n })
        : share ? say('{n} people have finished so far', { n })
        : finished === 1 ? say('and the only one so far') : say('of {n} people so far', { n });
    return [place, among];
}

// The first line of what gets shared, or nothing for staff and for anyone who isn't counted.
export function shareWords(world) {
    if (!world?.mine || world.mine.staff) return '';
    const share = beaten(world);
    return share ? say('I beat {n}% of today’s players at this', { n: share })
        : tongue() === 'en' ? `${nth(world.mine.place)} on Animal Battle Stats today` : say('Place {n} on Animal Battle Stats today', { n: count(world.mine.place) });
}
