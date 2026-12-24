// A QR code for a short address, so a phone can join a room from a stream (/vs-chat). Only what that takes: plain
// text of up to 42 letters, and enough spare information (level M) to be read off a compressed video.
// The numbers below are the QR standard's (ISO/IEC 18004). test/qr.test.js holds a code that a separate reader read.
const VERSIONS = [
    { size: 21, data: 16, spare: 10 },
    { size: 25, data: 28, spare: 16, dot: 18 },
    { size: 29, data: 44, spare: 26, dot: 22 }
];

// Arithmetic on bytes the way QR codes do it, for the spare information.
const [POWER, LOG] = [new Uint8Array(512), new Uint8Array(256)];
for (let at = 0, value = 1; at < 255; at += 1) {
    POWER[at] = POWER[at + 255] = value;
    LOG[value] = at;
    value = (value << 1) ^ (value & 128 ? 0x11d : 0);
}
const times = (a, b) => (a && b ? POWER[LOG[a] + LOG[b]] : 0);

function spareFor(data, count) {
    let key = [1];
    for (let at = 0; at < count; at += 1) key = [...key, 0].map((value, index) => value ^ (index ? times(key[index - 1], POWER[at]) : 0));
    const rest = [...data, ...new Array(count).fill(0)];
    for (let at = 0; at < data.length; at += 1) {
        const lead = rest[at];
        if (lead) key.forEach((value, index) => { rest[at + index] ^= times(value, lead); });
    }
    return rest.slice(data.length);
}

const MASKS = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => ((y >> 1) + Math.floor(x / 3)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
];
// Long lines, blocks and anything that looks like one of the three corners make a code harder to read.
function trouble(grid) {
    const size = grid.length;
    let sum = 0;
    let dark = 0;
    for (const turned of [false, true]) for (let a = 0; a < size; a += 1) {
        const line = Array.from({ length: size }, (_, b) => (turned ? grid[b][a] : grid[a][b]) ? 1 : 0).join('');
        for (const [run] of line.matchAll(/0{5,}|1{5,}/g)) sum += run.length - 2;
        for (const corner of ['00001011101', '10111010000']) for (let at = line.indexOf(corner); at >= 0; at = line.indexOf(corner, at + 1)) sum += 40;
        if (!turned) dark += line.replaceAll('0', '').length;
    }
    for (let y = 1; y < size; y += 1) for (let x = 1; x < size; x += 1) {
        const one = grid[y][x];
        if (one === grid[y - 1][x] && one === grid[y][x - 1] && one === grid[y - 1][x - 1]) sum += 3;
    }
    return sum + 10 * Math.floor(Math.abs((dark * 20) / (size * size) - 10));
}

// Rows of true (dark) and false, or null when the text is too long. An address has plain letters only.
export function makeQr(text) {
    const bytes = [...text].map((letter) => letter.charCodeAt(0));
    const version = VERSIONS.find(({ data }) => bytes.length <= data - 2);
    if (!version) return null;
    const { size, data, spare, dot } = version;

    // The text as bits: what kind it is, how long it is, the text, and filler up to the end.
    const bits = [4, 8].flatMap((width, index) => Array.from({ length: width }, (_, at) => ([4, bytes.length][index] >> (width - 1 - at)) & 1));
    for (const byte of bytes) for (let at = 7; at >= 0; at -= 1) bits.push((byte >> at) & 1);
    while (bits.length % 8) bits.push(0);
    const words = Array.from({ length: bits.length / 8 }, (_, at) => parseInt(bits.slice(at * 8, at * 8 + 8).join(''), 2));
    for (let filler = 0xec; words.length < data; filler ^= 0xec ^ 0x11) words.push(filler);
    const stream = [...words, ...spareFor(words, spare)];

    const grid = Array.from({ length: size }, () => new Array(size).fill(false));
    const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, dark) => { if (x >= 0 && y >= 0 && x < size && y < size) { grid[y][x] = dark; fixed[y][x] = true; } };
    for (let at = 0; at < size; at += 1) { set(6, at, at % 2 === 0); set(at, 6, at % 2 === 0); }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
        for (let y = -4; y <= 4; y += 1) for (let x = -4; x <= 4; x += 1) { const ring = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, ring !== 2 && ring !== 4); }
    }
    if (dot) for (let y = -2; y <= 2; y += 1) for (let x = -2; x <= 2; x += 1) set(dot + x, dot + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
    // Which mask was used, written twice next to the corners.
    const note = (mask) => {
        let rest = mask;
        for (let at = 0; at < 10; at += 1) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
        const code = ((mask << 10) | rest) ^ 0x5412;
        const bit = (at) => ((code >> at) & 1) === 1;
        for (let at = 0; at < 15; at += 1) {
            set(at < 8 ? 8 : at === 8 ? 7 : 14 - at, at < 6 ? at : at < 8 ? at + 1 : 8, bit(at));
            set(at < 8 ? size - 1 - at : 8, at < 8 ? 8 : size - 15 + at, bit(at));
        }
        set(8, size - 8, true);
    };
    note(0);

    // Two columns at a time from the right, up and down in turn, around everything that is already there.
    let at = 0;
    for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
        if (right === 6) right = 5;
        for (let step = 0; step < size; step += 1) for (const x of [right, right - 1]) {
            const y = up ? size - 1 - step : step;
            if (fixed[y][x]) continue;
            grid[y][x] = ((stream[at >> 3] >> (7 - (at & 7))) & 1) === 1;
            at += 1;
        }
    }

    const flip = (mask) => { for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) if (!fixed[y][x] && MASKS[mask](x, y)) grid[y][x] = !grid[y][x]; };
    let best = 0;
    let least = Infinity;
    for (let mask = 0; mask < 8; mask += 1) {
        flip(mask);
        note(mask);
        const sum = trouble(grid);
        if (sum < least) [best, least] = [mask, sum];
        flip(mask);
    }
    flip(best);
    note(best);
    return grid;
}

// The code as one drawing. The white border is part of a QR code: without it, no phone finds the corners.
export function qrSvg(text, label) {
    const grid = makeQr(text);
    if (!grid) return '';
    const runs = grid.flatMap((row, y) => [...row.map((dark) => (dark ? 1 : 0)).join('').matchAll(/1+/g)].map(({ 0: run, index }) => `M${index} ${y}h${run.length}v1h-${run.length}z`));
    const side = grid.length + 8;
    return `<svg viewBox="-4 -4 ${side} ${side}" role="img" aria-label="${label}" shape-rendering="crispEdges"><path fill="#fff" d="M-4-4h${side}v${side}h-${side}z"/><path fill="#000" d="${runs.join('')}"/></svg>`;
}
