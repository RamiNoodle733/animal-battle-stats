// Half of the matchup pages say in their title what else the page is: a fight simulator. The other half keeps the question alone.
// Which half a page is in hangs on its address and on nothing else, so it never changes and the two can be compared in a search
// report. Pages with a heading of their own (matchups.js) and "Human vs …" stay out of it.
export const saysSimulator = (slug) => [...slug].reduce((sum, letter) => (sum * 47 + letter.charCodeAt(0)) % 9973, 0) % 2 === 1;
