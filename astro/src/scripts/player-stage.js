import { paintBadge } from '../lib/prize.mjs';
// Draws a player into components/PlayerStage.astro: their profile and the shop show the same card.
import { scene } from './ground.js';
import { setPicture } from './player-link.js';
import { artVars, escapeHtml as esc } from './site.js';

export const frameClass = (frame) => (/^frame_[a-z0-9]+$/.test(frame || '') ? ` look-frame ${frame}` : '');

// The size of a name comes from how wide it really is (a W is three times an i), so it fills its line and never
// breaks inside a word. A long name of several words takes two lines, so its letters stay big.
const pen = document.createElement('canvas').getContext('2d');
function fitName(node, name) {
    pen.font = `900 100px ${getComputedStyle(node).fontFamily}`;
    const wide = (words) => pen.measureText(words.join(' ')).width / 100;
    const words = name.split(/\s+/);
    const lines = name.length > 16 && words.length > 1 ? words.slice(1).map((_, i) => Math.max(wide(words.slice(0, i + 1)), wide(words.slice(i + 1)))) : [wide(words)];
    node.style.setProperty('--em', (Math.min(...lines) * 1.02).toFixed(2));
}

// animal: a row of the animal index. nobody: what stands in the arena without one.
export function drawStage(root, { name, title, frame, animal, place, set, level = 1, prestige, nobody = '' }) {
    const $ = (selector) => root.querySelector(selector);
    const line = $('[data-p-name]');
    line.textContent = name;
    const mark = setPicture({ set });
    if (mark) line.insertAdjacentHTML('beforeend', mark);
    fitName(line, name);
    document.fonts.load(pen.font).then(() => { if (line.textContent === name) fitName(line, name); });
    $('[data-p-title]').textContent = title || '';
    $('[data-p-title]').hidden = !title;
    $('[data-p-frame]').className = `pf-frame${frameClass(frame)}`;
    $('[data-p-stage]').dataset.arena = animal?.g === 'sea' ? 'water' : 'land';
    scene($('.pf-land'), animal?.g === 'sea' ? null : place);
    scene($('.pf-water'), animal?.g === 'sea' && place === 'gold' ? place : null);
    $('[data-p-animal]').innerHTML = animal ? `<img class="animal-art" src="${animal.m}" alt="${esc(animal.n)}" style="${artVars(animal)}" decoding="async" />` : nobody;
    paintBadge($('[data-p-level]'), level, prestige);
}

// The bar under a level, and the numbers beside it.
export function drawXp(bar, text, have, need) {
    const count = (value) => Number(value || 0).toLocaleString('en-US');
    bar.firstElementChild.style.setProperty('--full', need ? Math.min(1, have / need).toFixed(3) : 1);
    text.textContent = need ? `${count(have)} / ${count(need)} XP` : 'Top level';
}
