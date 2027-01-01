// As many of the site's plain shape (images/human/human.svg) as were typed, up to a hundred one by one. Above that the
// number over their heads says it, and the crowd only gets denser. One alone is the picture as it is everywhere else.
const SKIN = [[0, 0xae, 0xb9, 0xdc], [.5, 0x78, 0x84, 0xb2], [1, 0x46, 0x50, 0x7a]];
const TONES = [1, .88, .95]; // neighbors differ a little, or a row is one blue wall

export const standing = n => n <= 100 ? Math.max(1, n) : n < 1000 ? 150 : 220;

export function crowd(shape, n) {
    const count = standing(n);
    const rows = [4, 12, 30, 60, 100, 150].findIndex(most => count <= most) + 1 || 7;
    const front = Math.ceil(count / rows);
    const gap = Math.min(120, (count > 100 ? 1000 : 560) / Math.max(1, front - 1));
    const width = Math.round(200 + gap * (front - 1)), height = 480 + 42 * (rows - 1);
    let paint = '', men = '';
    for (let row = 0; row < rows; row += 1) { // the back row first
        const light = 1 - (rows - 1 - row) * .1;
        TONES.forEach((tone, t) => {
            paint += '<linearGradient id="g' + row + t + '" gradientUnits="userSpaceOnUse" x1="0" y1="10" x2="0" y2="475">'
                + SKIN.map(([at, ...rgb]) => '<stop offset="' + at + '" stop-color="rgb(' + rgb.map(c => Math.round(c * light * tone)).join() + ')"/>').join('') + '</linearGradient>';
        });
        const inRow = Math.floor(count / rows) + (row < count % rows ? 1 : 0);
        const left = (width - 200 - gap * (inRow - 1)) / 2, foot = height - 42 * (rows - 1 - row);
        for (let i = 0; i < inRow; i += 1) {
            const odd = count === 1 ? 9 : (i * 7 + row * 5) % 9, size = .91 + odd / 100;
            const x = Math.min(width - 200 * size, Math.max(0, left + i * gap + 100 * (1 - size) + (count === 1 ? 0 : (odd - 4) * gap * .05)));
            const color = 'url(#g' + row + (i + row) % 3 + ')';
            men += '<use href="#man" transform="translate(' + x.toFixed(1) + ' ' + (foot - 480 * size).toFixed(1) + ') scale(' + size + ')" fill="' + color + '" stroke="' + color + '"/>';
        }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '"><defs>' + paint + shape + '</defs>' + men + '</svg>';
}
