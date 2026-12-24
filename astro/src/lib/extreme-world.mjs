// The words for how many finished today's Extreme Diff and where you stand among them (lib/world.js counts them).

// Not 'in the world': since December 23, 2026 people can also play inside Reddit posts, and those aren't counted here.
export const WHERE = 'on the site';
// The first day that was counted from its first minute. Before it a place would leave people out, so none is shown.
export const FIRST_DAY = 2;
// With this many people, a place past the hundredth says less than how many of them you beat.
export const SHARE_FROM = 1000;
const PLACES = 100;

const count = (value) => Number(value).toLocaleString('en-US');
const people = (value) => `${count(value)} ${value === 1 ? 'person' : 'people'}`;
export function nth(number) {
    const [tens, ones] = [number % 100, number % 10];
    return `${count(number)}${tens > 10 && tens < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[ones] || 'th'}`;
}
// Rounded down, so nobody is told they beat more people than they did.
const beaten = ({ finished, mine }) => (finished >= SHARE_FROM && mine.place > PLACES ? Math.floor((100 * mine.below) / finished) : 0);

// Before playing: two short lines.
export function startWords({ finished, best }) {
    if (!finished) return [`Nobody ${WHERE} has finished today yet.`, 'Finish now and you’re number 1.'];
    return [`${people(finished)} ${WHERE} ${finished === 1 ? 'has' : 'have'} finished today.`, `The best is ${best}.`];
}

// After playing: the place, and what it is a place among. `before`: how many were ahead when they last looked.
export function placeWords(world, before = null) {
    const { finished, mine } = world;
    const ahead = mine.place - 1;
    const passed = before === null ? 0 : Math.max(0, ahead - before);
    const share = beaten(world);
    const place = share ? `You beat ${share}% of today’s players` : `${mine.staff ? 'You’d be ' : ''}${nth(mine.place)} ${WHERE} ${passed ? 'now' : 'today'}`;
    const among = mine.staff ? `of ${people(finished)} so far. Staff don’t count`
        : passed ? `${people(passed)} passed you. ${people(finished)} so far`
        : share ? `${people(finished)} have finished so far`
        : finished === 1 ? 'and the only one so far' : `of ${people(finished)} so far`;
    return [place, among];
}

// The first line of what gets shared, or nothing for staff and for anyone who isn't counted.
export function shareWords(world) {
    if (!world?.mine || world.mine.staff) return '';
    const share = beaten(world);
    return share ? `I beat ${share}% of today’s players at this` : `${nth(world.mine.place)} on Animal Battle Stats today`;
}
