import { THINGS } from './line-up.mjs';

// The markup of one animal in the picture of /animal-size-comparison and of its row in the table. The build writes the page
// with it and scripts/size-stage.js the animals somebody adds, so both look the same.
const safe = (value) => String(value ?? '').replace(/[&<>"]/g, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[letter]));
const round = (value) => Math.round(value * 10) / 10;
export const picture = (one, width) => `/images/animals/v/${one.s}-${one.hash}-${width}.webp`;
// Both units are in the page; the page shows one of them.
export const units = ([metric, imperial]) => `<span class="u-m">${safe(metric)}</span><span class="u-f">${safe(imperial)}</span>`;

// Its place in the three pictures (lib/line-up.mjs). x, w, h: what the photo shows; y: the ground; t, u: the room of its name.
export const placeStyle = (places) => Object.entries(places).map(([key, p]) => `--x${key}:${round(p.px)};--w${key}:${round(p.pw)};--h${key}:${round(p.ph)};--y${key}:${round(p.y)};--t${key}:${round(p.x)};--u${key}:${round(p.w)};--l${key}:${round(p.line)}`).join(';');

const percent = (value) => `${Math.round(value * 10000) / 100}%`;
// Where the photo lies in the box that is as big as the animal: the photo has room around it. Also for components/BeatAnimals.astro.
export const photoPlace = ({ img: [left, top, width, height], turn }) => `left:${percent(left)};top:${percent(top)};width:${percent(width)};height:${percent(height)}${turn ? `;transform:rotate(${turn}deg)` : ''}`;
function photoOf(one, places, { first = false } = {}) {
    if (one.thing) return `<img src="${THINGS[one.thing]}" alt="" />`;
    if (one.person) return '<img src="/images/human/human.svg" width="200" height="480" alt="" />';
    const [, , width] = one.img, wide = (p, of) => Math.ceil((p.pw * width / of) * 100);
    const sizes = `(max-width: 560px) ${wide(places.s, 390)}vw, (max-width: 940px) ${wide(places.m, 720)}vw, ${Math.ceil(places.l.pw * width)}px`;
    return `<img src="${picture(one, one.widths.at(-1))}" srcset="${one.widths.map((w) => `${picture(one, w)} ${w}w`).join(', ')}" sizes="${sizes}" alt="${safe(one.name)}"${first ? ' fetchpriority="high"' : ''} decoding="async" style="${photoPlace(one)}" />`;
}

export function figureHtml(one, places, options) {
    const inside = `<span class="sz-in"${one.person || one.left ? '' : ' data-turned'}>${photoOf(one, places, options)}</span>`;
    const pic = one.person ? `<span class="sz-pic">${inside}</span>` : `<button class="sz-pic" type="button" data-pick="${one.s}" aria-label="${safe(one.name)}, ${safe(one.sizes[0])}">${inside}</button>`;
    const ground = one.ground ? ` data-ground="${safe(one.ground)}"` : '';
    return `<li class="sz-one" data-one="${one.s || 'person'}" data-at="${one.at || 'land'}"${ground} style="${placeStyle(places)}">${one.line ? '<i class="sz-line"></i>' : ''}${pic}<span class="sz-tag"><b>${safe(one.name)}</b><small>${units(one.sizes)}</small></span></li>`;
}

const cell = (value) => (value ? `${units(value)}${value[2] ? `<small>${safe(value[2])}</small>` : ''}` : '');
export function rowHtml(one) {
    const [length, height, weight] = one.row;
    const name = one.person ? `<b>${safe(one.name)}</b>` : `<a href="/stats/${one.s}">${safe(one.name)}</a>`;
    return `<tr data-row="${one.s || 'person'}"><th scope="row">${name}</th><td>${cell(height)}</td><td>${cell(length)}</td><td>${cell(weight)}</td><td>${one.person ? '' : `<button type="button" data-out="${one.s}" aria-label="Take out the ${safe(one.name)}">×</button>`}</td></tr>`;
}
