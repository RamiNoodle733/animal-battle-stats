// Leagues: friends who play Extreme Diff (/extreme-diff) in one table, every day. What the page
// (scripts/extreme-diff-league.js) and the server (lib/leagues.js, server/league-card.js) both go by.

// A league's code in its link, /league/k7m2x9p. Without vowels it never spells a word, and nothing in it looks like
// something else on a whiteboard.
export const LETTERS = '23456789bcdfghjkmnpqrstvwxz';
export const CODE = new RegExp(`^[${LETTERS}]{7}$`);
export const LONG = { title: 24, name: 20 }; // letters in a league's name and in a person's
export const MOST = 300; // people in one league
export const MINE = 20; // leagues one person is in
export const ROWS = 50; // rows of a view that travel
export const VIEWS = ['today', 'week', 'all'];

// Who stands beside a name. The first one is drawn at random, a tap takes the next.
export const FACES = ['honey-badger', 'capybara', 'snow-leopard', 'red-panda', 'gray-wolf', 'african-lion', 'orca', 'goose', 'giant-panda', 'polar-bear',
    'gorilla', 'great-white-shark', 'komodo-dragon', 'emperor-penguin', 'bald-eagle', 'raccoon', 'axolotl', 'king-cobra', 'koala', 'cheetah', 'moose',
    'octopus', 'snowy-owl', 'fennec-fox', 'african-elephant', 'meerkat', 'bengal-tiger', 'sea-otter', 'cassowary', 'hippopotamus', 'red-fox', 'sloth',
    'nile-crocodile', 'llama', 'wolverine', 'giraffe', 'galapagos-tortoise', 'black-panther', 'flamingo', 'walrus'];

// A week runs from Monday to Sunday, by the game's own days. Its day 0 was Tuesday, December 22, 2026.
import { weekOfDay as weekOf } from './week.mjs';
export { weekOf };
const weekday = (day) => (day + 1) % 7;

const SCORE = {
    today: (row) => row.today?.score ?? null,
    week: (row) => (row.on ? row.week : null),
    all: (row) => (row.played ? row.all : null)
};
export const scoreIn = (row, view) => SCORE[view](row);

// The place of every row in every view, null without a score there. The same score is the same place.
export function placed(rows) {
    const places = VIEWS.map((view) => [view, rows.map(SCORE[view]).filter((score) => score !== null).sort((a, b) => b - a)]);
    return rows.map((row) => ({ ...row, place: Object.fromEntries(places.map(([view, scores]) => [view, SCORE[view](row) === null ? null : scores.indexOf(SCORE[view](row)) + 1])) }));
}

// members: [{ id, name, animal, days: [[day, score, grades], …], sum, played }], with at least their last two weeks in `days`.
// `on` has a bit for each day of this week that somebody played, Monday first.
export function standings(members, today, current = weekOf(today)) {
    return placed(members.map(({ id, name, animal, days = [], sum = 0, played = 0 }) => {
        const [, score, grades] = days.find(([day]) => day === today) || [];
        const week = days.filter(([day]) => weekOf(day) === current);
        return {
            id, name, animal,
            today: score === undefined ? null : { score, grades },
            week: week.reduce((total, [, points]) => total + points, 0),
            on: week.reduce((bits, [day]) => bits | (1 << weekday(day)), 0),
            all: sum,
            played
        };
    }));
}

// The best on top. Whoever has no score yet stands below, the ones who are ahead this week first.
const after = (place) => place ?? Infinity;
const against = (a, b, view) => (after(a.place[view]) === after(b.place[view]) ? 0 : after(a.place[view]) - after(b.place[view]));
export const inView = (rows, view) => [...rows].sort((a, b) => against(a, b, view) || against(a, b, 'week') || against(a, b, 'all') || a.name.localeCompare(b.name));

// Who had the most last week, when at least two people played in it. Several names when they have the same.
export function winner(members, today, current = weekOf(today)) {
    const sums = members.map(({ name, days = [] }) => ({ name, points: days.filter(([day]) => weekOf(day) === current - 1).reduce((total, [, points]) => total + points, 0) })).filter(({ points }) => points);
    if (sums.length < 2) return null;
    const points = Math.max(...sums.map((each) => each.points));
    return { names: sums.filter((each) => each.points === points).map(({ name }) => name), points };
}

// What goes into the group chat above the link: today's table, and who it is waiting for.
export function tableWords({ name, rows }, day, say) {
    const played = inView(rows, 'today').filter(({ today }) => today);
    const missing = inView(rows, 'today').filter(({ today }) => !today).slice(0, 8).map((row) => row.name).join(', ');
    return [
        say('{league}, day {n}', { league: name, n: day + 1 }),
        ...played.slice(0, 10).map((row) => `${row.place.today}. ${row.name} ${row.today.score}`),
        ...(missing ? [say('Still to play: {names}', { names: missing })] : [])
    ].join('\n');
}
