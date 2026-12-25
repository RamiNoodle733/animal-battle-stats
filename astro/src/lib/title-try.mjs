// Half of the matchup pages say in their title what else the page is: a fight simulator. The other half keeps the question alone.
// Which half a page is in hangs on its address and on nothing else, so it never changes and the two can be compared in a search
// report. Pages with a heading of their own (matchups.js) and "Human vs …" stay out of it.
export const saysSimulator = (slug) => [...slug].reduce((sum, letter) => (sum * 47 + letter.charCodeAt(0)) % 9973, 0) % 2 === 1;

// The same with the line under the title. One half tells who wins and by how much, as all of them did until December 25, 2026. The other
// half asks how many of the loser it takes, which the page answers with a button after the fight and Google's own answer doesn't.
// This half has nothing to do with the one above, so both can be read in the same report.
export const asksHowMany = (slug) => [...slug].reduce((sum, letter) => (sum * 43 + letter.charCodeAt(0)) % 9923, 0) % 2 === 1;

// The animal pages the same way: one half gives the numbers, the other asks how strong the animal is and says what can be done there.
export const asksHowStrong = (slug) => [...slug].reduce((sum, letter) => (sum * 43 + letter.charCodeAt(0)) % 9967, 0) % 2 === 1;
