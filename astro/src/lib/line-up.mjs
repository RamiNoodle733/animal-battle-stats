// Where everybody stands on /animal-size-comparison: rows of animals, one scale for all of them, and that scale as big as
// the picture allows. Used by the build (the page opens with everybody in place), by scripts/size-stage.js in the browser and
// by scripts/images/build-sizes.mjs, so all three draw the same picture.
//
// Sizes are centimetres; the picture is measured in its own units (a phone's is 390 wide, whatever the phone).

// The three pictures: phones, tablets, computers. name, size: the letters under an animal; tag: the room they take; rows: how
// much bigger everybody must get for one more row.
export const BOXES = Object.freeze({
    s: { w: 390, h: 400, name: 15, size: 12, tag: 38, gap: 9, side: 10, top: 12, row: 6 },
    m: { w: 720, h: 500, name: 18, size: 14, tag: 46, gap: 14, side: 16, top: 16, row: 8 },
    l: { w: 1080, h: 560, name: 20, size: 15, tag: 50, gap: 20, side: 22, top: 20, row: 10 }
});

// More animals, a taller picture; no taller than a phone shows at once.
export const boxFor = (key, many) => ({ ...BOXES[key], h: Math.min(BOXES[key].h + 24 * Math.max(0, many - 7), { s: 560, m: 620, l: 640 }[key]) });

const nf = (value, digits = 0) => Number(value).toLocaleString('en-US', { maximumFractionDigits: digits });
export const metres = (cm) => (cm >= 100 ? `${nf(cm / 100, cm >= 1000 ? 0 : 2)} m` : cm >= 1 ? `${nf(cm, 1)} cm` : `${nf(cm * 10, 1)} mm`);
// Feet and inches, the way people say how tall somebody is.
export function feet(cm) {
    const inches = cm / 2.54;
    if (inches < 12) return `${nf(inches, inches < 1 ? 2 : 1)} in`;
    if (inches >= 240) return `${nf(inches / 12)} ft`;
    const whole = Math.round(inches), rest = whole % 12;
    return `${(whole - rest) / 12} ft${rest ? ` ${rest} in` : ''}`;
}

// What stands beside the animals: a person (images/human/human.svg is 200 by 480). A person says nothing about the size of a
// spider, so small animals stand next to a tennis ball and the smallest next to a paper clip.
const PERSON = 175;
export const personOf = (cm = PERSON) => ({ person: 1, name: cm === PERSON ? 'Person' : 'You', sizes: [`${metres(cm)} tall`, `${feet(cm)} tall`], w: cm * 200 / 480, h: cm, row: [null, [metres(cm), feet(cm)], null] });
export const THINGS = Object.freeze({ ball: '/images/size/tennis-ball.webp', clip: '/images/size/paper-clip.webp' });
const BALL = { person: 1, thing: 'ball', name: 'Tennis ball', sizes: ['6.7 cm wide', '2.6 in wide'], w: 6.7, h: 6.7, row: [['6.7 cm', '2.6 in', 'across'], null, ['58 g', '2 oz']] };
const CLIP = { person: 1, thing: 'clip', name: 'Paper clip', sizes: ['3.3 cm long', '1.3 in long'], w: 3.3, h: 0.9, row: [['3.3 cm', '1.3 in'], null, null] };
export function besideFor(figures, cm) {
    const most = Math.max(0, ...figures.map((one) => Math.max(one.w, one.h)));
    return !figures.length || most >= 40 ? personOf(cm) : most >= 4 ? BALL : CLIP;
}

// How wide a name is in the site's display letters, in letter heights.
const NARROW = { i: 0.22, j: 0.22, l: 0.22, I: 0.22, ' ': 0.22, "'": 0.2, f: 0.32, r: 0.33, t: 0.33, m: 0.72, w: 0.71, M: 0.7, W: 0.74 };
export const nameWidth = (name) => [...name].reduce((sum, letter) => sum + (NARROW[letter] ?? 0.455), 0);
// The same for the line below it, in the body letters.
const sizeWidth = (text) => text.length * 0.5;

// What an animal needs at the least, so that its name and size can be read under it.
const label = (one, box) => Math.max(nameWidth(one.name) * box.name, Math.max(...one.sizes.map(sizeWidth)) * box.size) + 4;
const slot = (one, scale, box) => Math.max(one.w * scale, (one.line || 0) * scale, one.label ?? label(one, box));

// The biggest animals first; the person stays in front.
export const bySize = (list) => [...list].sort((a, b) => Number(Boolean(b.person)) - Number(Boolean(a.person)) || Math.max(b.w * b.h, 0) - Math.max(a.w * a.h, 0));

const rowOf = (list, from, to, scale, box) => {
    let width = 0, height = 0;
    for (let i = from; i < to; i += 1) { width += slot(list[i], scale, box) + (i > from ? box.gap : 0); height = Math.max(height, list[i].h * scale); }
    return { width, height };
};

// The least height that everybody needs at this scale, and where each row begins.
function rowsAt(list, scale, box) {
    const room = box.w - 2 * box.side;
    const best = Array(list.length + 1).fill(Infinity), next = [];
    best[list.length] = 0;
    for (let i = list.length - 1; i >= 0; i -= 1) {
        for (let j = i + 1; j <= list.length; j += 1) {
            const { width, height } = rowOf(list, i, j, scale, box);
            if (width > room) break;
            const all = height + box.tag + box.row + best[j];
            if (all < best[i]) { best[i] = all; next[i] = j; }
        }
    }
    return { height: best[0], next };
}

// Among the ways that fit, the one with the most even rows.
function evenRows(list, scale, box) {
    const room = box.w - 2 * box.side, tall = box.h - box.top;
    let best = null;
    const walk = (from, starts, height, uneven) => {
        if (height > tall || (best && uneven >= best.uneven)) return;
        if (from === list.length) { best = { starts, uneven }; return; }
        for (let to = from + 1; to <= list.length; to += 1) {
            const row = rowOf(list, from, to, scale, box);
            if (row.width > room) break;
            walk(to, [...starts, from], height + row.height + box.tag + box.row, uneven + ((room - row.width) / room) ** 2);
        }
    };
    walk(0, [], 0, 0);
    return best.starts;
}

// The biggest scale at which everybody fits.
function biggest(all, box) {
    let low = 0, high = 4000;
    for (let i = 0; i < 34; i += 1) {
        const middle = (low + high) / 2;
        if (rowsAt(all, middle, box).height <= box.h - box.top) low = middle; else high = middle;
    }
    return low;
}

// list: { name, sizes: [text, text], w, h, line, person }. Gives the scale (units per centimetre) and, for each one in the list's
// order, its place: x and w of its place, px, pw, ph of the picture in it, y of the ground it stands on (from the top).
export function lineUp(list, box) {
    if (!list.length) return { scale: 1, places: [] };
    const measured = list.map((one, i) => ({ ...one, i, label: label(one, box) }));
    const tall = box.h - box.top;
    // The person stands first, unless that costs a row or makes everybody smaller (a whale fills a whole row).
    const others = measured.filter((one) => !one.person), first = measured[0].person ? measured[0] : null;
    let best = null;
    for (let at = 0; at < (first ? measured.length : 1); at += 1) {
        const all = first ? [...others.slice(0, at), first, ...others.slice(at)] : measured;
        const scale = biggest(all, box) * (all.length > 3 ? 0.975 : 0.995), starts = evenRows(all, scale, box);
        const good = scale * (1 - (box.rows || 0.05) * starts.length) * (at ? 0.98 : 1);
        if (!best || good > best.good) best = { all, scale, starts, good };
    }
    const { all, scale, starts } = best;
    const rows = starts.map((from, i) => ({ from, to: starts[i + 1] ?? all.length }));
    const used = rows.reduce((sum, { from, to }) => sum + rowOf(all, from, to, scale, box).height + box.tag + box.row, 0);
    const spare = Math.max(0, tall - used) / rows.length;
    const places = [];
    let y = box.top;
    for (const { from, to } of rows) {
        const { width, height } = rowOf(all, from, to, scale, box);
        const extra = (box.w - 2 * box.side - width) / (to - from);
        const ground = y + spare + height;
        let x = box.side;
        for (let i = from; i < to; i += 1) {
            const one = all[i], w = slot(one, scale, box) + extra;
            const pw = one.w * scale, ph = one.h * scale;
            places[one.i] = { x, w, px: x + (w - pw) / 2, pw, ph, y: ground, line: (one.line || 0) * scale };
            x += w + box.gap;
        }
        y = ground + box.tag + box.row;
    }
    return { scale, places };
}
