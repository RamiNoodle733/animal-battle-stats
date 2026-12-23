// The Most Mid Animal certificate (/most-mid): one drawing, used on the page, on paper and in the
// link picture. Letter size on its side (1100 x 850). Words only: printables carry no animal pictures.
import { ordinal } from './most-mid.mjs';

const W = 1100;
const H = 850;
const MIDDLE = W / 2;
const n = (value) => Math.round(value * 100) / 100;
const esc = (value) => String(value).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);

// Wavy threads along the four sides of the frame, each a little ahead of the last, weave the band.
// They start and stop under the round corners. One wave is two curves, so the drawing stays small.
function weave(inset, swing, threads) {
    const side = (from, length, waves, across, turned) => {
        const half = length / waves / 2;
        const at = (along, off) => (turned ? `${n(across + off)} ${n(along)}` : `${n(along)} ${n(across + off)}`);
        let path = '';
        for (let index = 0; index < threads; index += 1) {
            const begin = from - (index / threads) * half * 2;
            path += `M${at(begin, 0)}Q${at(begin + half / 2, swing * 2)} ${at(begin + half, 0)}`;
            for (let step = 2; step <= waves * 2; step += 1) path += `T${at(begin + half * step, 0)}`;
        }
        return path;
    };
    const [wide, high] = [W - inset * 2, H - inset * 2];
    return side(inset, wide, 25, inset, false) + side(inset, wide, 25, H - inset, false) + side(inset, high, 19, inset, true) + side(inset, high, 19, W - inset, true);
}

// (The corners are one drawing used four times. Copies made with <use> don't see the stylesheet's
// ".mm-cert" rules, so the corner carries its colours itself.)
// A rosette like the ones on old bank notes: a wave wrapped round a circle, then the same line again
// and again, each time turned a little.
function rosette(id, look, cx, cy, inner, outer, petals, turns) {
    const middle = (inner + outer) / 2;
    const swing = (outer - inner) / 2;
    const steps = petals * 12;
    let path = '';
    for (let step = 0; step < steps; step += 1) {
        const angle = (step / steps) * Math.PI * 2;
        const radius = middle + swing * Math.sin(petals * angle);
        path += `${step ? 'L' : 'M'}${n(cx + Math.cos(angle) * radius)} ${n(cy + Math.sin(angle) * radius)}`;
    }
    const again = Array.from({ length: turns - 1 }, (_, turn) => `<use href="#${id}" transform="rotate(${n(((turn + 1) / turns) * (360 / petals))} ${cx} ${cy})"/>`).join('');
    return `<g ${look}><path id="${id}" d="${path}Z"/>${again}</g>`;
}
const cog = (cx, cy, radius, teeth, depth) => {
    let path = '';
    for (let step = 0; step < teeth * 2; step += 1) {
        const angle = (step / (teeth * 2)) * Math.PI * 2;
        const reach = step % 2 ? radius - depth : radius;
        path += `${step ? 'L' : 'M'}${n(cx + Math.cos(angle) * reach)} ${n(cy + Math.sin(angle) * reach)}`;
    }
    return `${path}Z`;
};

// The small print of the frame: the word, all the way round.
const MIDS = Object.freeze({ across: 92, down: 68 });
const words = (count) => Array(count).fill('mid').join(' ');
const small = (x, y, length, count, turn) => `<text class="mm-tiny" transform="translate(${x} ${y})${turn ? ` rotate(${turn})` : ''}" textLength="${length}" lengthAdjust="spacing">${words(count)}</text>`;

// The gold seal, on the certificate and beside the alpaca at the top of the page. `id` keeps two on one page apart.
export function seal({ winner, animals }, { x, y, r }, id) {
    return `<defs><linearGradient id="${id}-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbe7a1"/><stop offset="0.35" stop-color="#d9a93c"/><stop offset="0.6" stop-color="#f3d27a"/><stop offset="1" stop-color="#a87515"/></linearGradient><path id="${id}-ring" d="M${x - 53} ${y}a53 53 0 1 1 106 0a53 53 0 1 1 -106 0"/></defs>
<path d="${cog(x, y, r, 44, 6)}" fill="url(#${id}-gold)" stroke="#8a5f12" stroke-width="0.8"/>
<circle cx="${x}" cy="${y}" r="63" class="mm-seal" stroke-width="1.2"/><circle cx="${x}" cy="${y}" r="43" class="mm-seal" stroke-width="0.8"/>
<text class="mm-caps mm-ring" font-size="10.6"><textPath href="#${id}-ring" textLength="326" lengthAdjust="spacing">EXACTLY IN THE MIDDLE · ${winner.above} ABOVE · ${winner.below} BELOW · </textPath></text>
<g text-anchor="middle" class="mm-sealed"><text class="mm-caps" x="${x}" y="${y + 9}" font-size="33">${winner.rank}</text><text class="mm-serif" x="${x}" y="${y + 26}" font-size="14">of ${animals}</text></g>`;
}

export const NAME_LINE = Object.freeze({ width: 560, size: 88 });

// `award`: data/most-mid.json. `name`: who it is for, or empty for a line to write on. `hint` is a
// faint example on that line, for the page only.
export function certificate(award, name = '', hint = '') {
    const { animals, fights, winner } = award;
    const count = (value) => value.toLocaleString('en-US');
    const record = winner.drawn ? `won ${winner.won}, lost ${winner.lost} and drawn ${winner.drawn}` : `won ${winner.won} and lost ${winner.lost}`;
    return `<svg class="mm-cert" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="mm-cert-title">
<title id="mm-cert-title">Certificate of Being Mid. The alpaca is the most mid animal of ${award.year}: ${ordinal(winner.rank)} of ${animals}, with ${winner.above} animals above it and ${winner.below} below it.</title>
<defs>
<radialGradient id="mm-paper" cx="50%" cy="46%" r="75%"><stop offset="0" stop-color="#fffaf0"/><stop offset="0.62" stop-color="#f8efdb"/><stop offset="1" stop-color="#eadbb9"/></radialGradient>
</defs>
<rect class="mm-paper" width="${W}" height="${H}" fill="url(#mm-paper)"/>
${rosette('mm-far', 'class="mm-water"', MIDDLE, 402, 96, 262, 24, 7)}
${rosette('mm-near', 'class="mm-water"', MIDDLE, 402, 20, 128, 12, 5)}
<rect x="20" y="20" width="${W - 40}" height="${H - 40}" class="mm-rule" stroke-width="3.5"/>
<path class="mm-weave" d="${weave(49, 15, 5)}"/>
<path class="mm-weave dark" d="${weave(49, 8, 2)}"/>
<rect x="77" y="77" width="${W - 154}" height="${H - 154}" class="mm-rule" stroke-width="1.6"/>
<rect x="92" y="92" width="${W - 184}" height="${H - 184}" class="mm-rule" stroke-width="0.7"/>
<g id="mm-corner"><circle cx="49" cy="49" r="33" fill="#f6ecd4" stroke="#241c10"/>${rosette('mm-petals', 'fill="none" stroke="#b98a2c" stroke-width="0.9"', 49, 49, 7, 30, 10, 4)}${rosette('mm-heart', 'fill="none" stroke="#241c10" stroke-width="0.55" opacity="0.75"', 49, 49, 3, 12, 6, 2)}</g>
${[[W - 98, 0], [0, H - 98], [W - 98, H - 98]].map(([x, y]) => `<use href="#mm-corner" x="${x}" y="${y}"/>`).join('')}
${small(94, 86.4, W - 188, MIDS.across, 0)}${small(W - 94, H - 86.4, W - 188, MIDS.across, 180)}${small(W - 86.4, 94, H - 188, MIDS.down, 90)}${small(86.4, H - 94, H - 188, MIDS.down, -90)}
<g text-anchor="middle">
<text class="mm-caps" x="${MIDDLE}" y="146" font-size="23" letter-spacing="7">ANIMAL BATTLE STATS</text>
<text class="mm-black" x="${MIDDLE}" y="230" font-size="82">Certificate of Being Mid</text>
<text class="mm-serif" x="${MIDDLE}" y="284" font-size="25">This certifies that</text>
<text class="mm-name" x="${MIDDLE}" y="366" font-size="${NAME_LINE.size}" data-mm-name>${esc(name)}</text>${hint && !name ? `<text class="mm-name mm-hint" x="${MIDDLE}" y="366" font-size="${NAME_LINE.size}" aria-hidden="true">${esc(hint)}</text>` : ''}
<path d="M${MIDDLE - NAME_LINE.width / 2 - 20} 386H${MIDDLE + NAME_LINE.width / 2 + 20}" class="mm-rule" stroke-width="1"/>
<text class="mm-serif" x="${MIDDLE}" y="424" font-size="25">is an alpaca, and that the alpaca is</text>
<text class="mm-caps" x="${MIDDLE}" y="478" font-size="41" letter-spacing="2.5">THE MOST MID ANIMAL OF ${award.year}</text>
<text class="mm-serif" x="${MIDDLE}" y="522" font-size="20.5">All ${animals} animals on Animal Battle Stats were matched against each other, one on one, by calculation.</text>
<text class="mm-serif" x="${MIDDLE}" y="549" font-size="20.5">After ${count(fights)} fights, the alpaca had ${record}.</text>
<text class="mm-serif" x="${MIDDLE}" y="576" font-size="20.5">${winner.above} animals are above it. ${winner.below} animals are below it.</text>
<text class="mm-serif lean" x="${MIDDLE}" y="611" font-size="23">It could not have been more in the middle.</text>
</g>
${seal(award, { x: MIDDLE, y: 706, r: 74 }, 'mm-cert')}
<path d="M112 690H438M662 690H988" class="mm-rule" stroke-width="1"/>
<g text-anchor="middle"><text class="mm-serif" x="275" y="711" font-size="17">Signed for the alpaca, which cannot hold a pen</text><text class="mm-serif" x="825" y="711" font-size="17">Date</text></g>
<text class="mm-serif" x="110" y="747" font-size="14">No animals fought. It was math.</text>
<text class="mm-serif" x="${W - 110}" y="747" font-size="14" text-anchor="end">animalbattlestats.com/most-mid</text>
</svg>`;
}

// How many times it says so, border and all. (The title is for screen readers and isn't on the paper.)
export const countMids = (svg) => svg.replace(/<title[\s\S]*?<\/title>/, '').match(/\bmid\b/gi).length;

// The look of the words and lines, shared by the page and the picture maker. Fonts are named by the page.
export const CERTIFICATE_CSS = `
.mm-cert { display: block; width: 100%; height: auto; color: #241c10; }
.mm-cert text { fill: #241c10; }
.mm-cert .mm-caps { font-family: "MM Caps", "Times New Roman", serif; font-weight: 700; }
.mm-cert .mm-black { font-family: "MM Black", "Old English Text MT", serif; font-weight: 700; }
.mm-cert .mm-serif { font-family: "MM Serif", Georgia, serif; }
.mm-cert .mm-serif.lean { font-style: italic; }
.mm-cert .mm-name { font-family: "MM Script", "Edwardian Script ITC", cursive; }
.mm-cert .mm-tiny { font: 6.4px "MM Serif", Georgia, serif; fill: #6b5630; }
.mm-cert .mm-rule { fill: none; stroke: #241c10; }
.mm-cert .mm-weave { fill: none; stroke: #b98a2c; stroke-width: 0.9; }
.mm-cert .mm-weave.dark { stroke: #241c10; stroke-width: 0.55; opacity: 0.75; }
.mm-cert .mm-water { fill: none; stroke: #d8b566; stroke-width: 0.7; opacity: 0.34; }
.mm-cert .mm-seal { fill: none; stroke: #6f4b0b; }
.mm-cert .mm-ring, .mm-cert .mm-sealed text { fill: #4b3104; }
`;
