// As many of the site's plain shape as were typed, up to a hundred one by one. Above that the number over their heads
// says it, and the crowd only gets denser. One alone is images/human/human.svg, as it is everywhere else.
// That picture's outline in a single line, so a phone draws two hundred of them at once.
const MAN = 'M98 10L90 13L84 19L79 26L77 35L76 43L79 53L82 59L88 66L89 86L71 88L63 91L58 94L54 94L50 97L48 101L38 198L30 295L31 298L34 302L38 304L40 305L45 305L48 304L50 302L52 298L53 292L52 287L57 234L58 247L62 252L68 257L65 364L64 448L64 458L58 460L55 464L54 467L58 471L66 474L77 475L85 474L90 471L93 468L93 465L92 462L94 456L99 258L101 258L106 456L108 462L107 464L106 467L110 471L114 474L120 475L129 475L135 474L141 472L144 469L145 467L145 464L142 460L136 458L136 448L134 364L132 257L138 252L141 247L143 234L148 287L146 292L147 298L150 302L152 304L156 305L161 305L164 303L167 300L169 298L169 292L168 289L161 198L152 101L150 97L146 94L142 94L136 90L129 88L111 86L111 66L116 61L121 53L123 43L123 33L119 23L112 15L106 11Z';
const SKIN = [[0, 0xae, 0xb9, 0xdc], [.5, 0x78, 0x84, 0xb2], [1, 0x46, 0x50, 0x7a]];
const TONES = [1, .88, .95]; // neighbors differ a little, or a row is one blue wall

export const standing = n => n <= 100 ? Math.max(1, n) : n < 1000 ? 150 : 220;

export function crowd(n) {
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
            const odd = (i * 7 + row * 5) % 9, size = .91 + odd / 100;
            const x = Math.min(width - 200 * size, Math.max(0, left + i * gap + 100 * (1 - size) + (odd - 4) * gap * .05));
            men += '<use href="#man" transform="translate(' + x.toFixed(1) + ' ' + (foot - 480 * size).toFixed(1) + ') scale(' + size + ')" fill="url(#g' + row + (i + row) % 3 + ')"/>';
        }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '"><defs>' + paint + '<path id="man" d="' + MAN + '"/></defs>' + men + '</svg>';
}
