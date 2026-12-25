// Two or more of one animal stand in the arena as a crowd: the same photo, up to MOST times. Above that the number
// says how many there are. The rows get bigger toward the front, and nobody stands exactly behind somebody else.
// Versus (astro/src/scripts/versus.js) and the picture of a shared fight (server/matchup-card.js) both draw it from here.
export const MOST = 30;
// By the number of rows: how wide and how high the biggest one may be, in hundredths of the stage, and how many of its
// own heights the crowd is deep.
const ROOM = { few: [66, 78, 0.55], 2: [44, 57, 1.2], 3: [36, 48, 2.1], 4: [31, 42, 2.8] };
// Up to six have a place of their own, so everybody can be counted at a glance: [x, y, size], the leader first.
const FEW = {
    2: [[0.12, 0, 1], [0.95, 0.75, 0.86]],
    3: [[0.5, 0, 1], [0, 0.8, 0.82], [1, 0.8, 0.82]],
    4: [[0.28, 0, 1], [0.98, 0.12, 0.94], [0, 0.95, 0.8], [0.68, 1, 0.8]],
    5: [[0.3, 0, 1], [1, 0.1, 0.94], [0, 0.9, 0.78], [0.52, 1, 0.78], [1, 0.95, 0.78]],
    6: [[0.5, 0, 1], [0, 0.12, 0.92], [1, 0.12, 0.92], [0.04, 1, 0.76], [0.5, 0.95, 0.76], [0.96, 1, 0.76]]
};

// Where each one stands: x 0 to 1 from left to right, y 0 (in front) to 1 (at the back), z the rows from the back,
// its size, and how late it follows the others, 0 to 1. The first one is the leader in the middle of the front row.
export function crowd(count) {
    if (FEW[count]) return FEW[count].map(([x, y, size], index) => ({ x, y, z: FEW[count].length - index, size, late: index / FEW[count].length, room: ROOM[count < 4 ? 'few' : 2], span: [1.3, 1.8, 2, 2.4, 2.4][count - 2] }));
    const all = Math.min(MOST, Math.floor(count));
    const rows = all < 10 ? 2 : all < 20 ? 3 : 4;
    const spots = [];
    let left = all;
    for (let row = 0; row < rows; row += 1) { // from the front to the back, where there are more of them
        const share = row === rows - 1 ? left : Math.round((all / rows) * (0.8 + (0.4 * row) / (rows - 1)));
        left -= share;
        const depth = row / (rows - 1);
        for (let index = 0; index < share; index += 1) {
            const nth = spots.length;
            const loose = (((nth * 37) % 11) / 10 - 0.5) * 0.5; // the same every time
            const step = (((nth * 53) % 7) / 6) * 0.5 / (rows - 1); // nobody stands in line
            const x = share === 1 ? 0.5 : Math.min(1, Math.max(0, (index + loose + (row % 2 ? 0.25 : 0)) / (share - 1)));
            spots.push({ x, y: Math.min(1, depth + step), row, z: rows - row, size: 1 - 0.42 * depth, late: ((nth * 5) % 7) / 6 });
        }
    }
    // The one nearest to the middle of the front row leads.
    const front = spots.filter((spot) => spot.row === 0);
    const leader = front.reduce((best, spot) => (Math.abs(spot.x - 0.5) < Math.abs(best.x - 0.5) ? spot : best));
    spots.splice(spots.indexOf(leader), 1);
    return [{ ...leader, y: 0, z: rows + 1, size: 1.18, late: 0, room: ROOM[rows], span: (all / rows) * 0.9 }, ...spots];
}
