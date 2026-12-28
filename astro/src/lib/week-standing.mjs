import { count, say, tongue } from './tongue.mjs';

export function ordinal(n) {
    const teens = n % 100 >= 11 && n % 100 <= 13;
    return n + (!teens && ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
}

export const position = (n) => tongue() === 'en' ? ordinal(n) : count(n);
export const heading = (rank, signedIn) => say(signedIn ? 'You’re {n} this week' : 'You’d be {n} this week', { n: position(rank) });
export const passLine = (missing, name) => say('{n} XP more and you pass {name}', { n: count(missing), name });
export const behind = ({ rows, place }) => rows.find((row) => row.rank === place + 1);
