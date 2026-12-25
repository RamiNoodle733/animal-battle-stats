// More than six of one animal stand in the arena as a crowd: the same photo, up to MOST times. Above that the number
// says how many there are. The rows get bigger toward the front, and nobody stands exactly behind somebody else.
export const MOST = 30;

// Where each one stands: x 0 to 1 from left to right, y 0 (in front) to 1 (at the back), z the rows from the back,
// its size, and how late it follows the others, 0 to 1. The first one is the leader in the middle of the front row.
export function crowd(count) {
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
    return [{ ...leader, y: 0, z: rows + 1, size: 1.18, late: 0 }, ...spots];
}
