// Draws a player into components/PlayerStage.astro: their profile and the shop show the same card.
import { artVars, escapeHtml as esc } from './site.js';

export const frameClass = (frame) => (/^frame_[a-z0-9]+$/.test(frame || '') ? ` look-frame ${frame}` : '');

// animal: a row of the animal index. nobody: what stands in the arena without one.
export function drawStage(root, { name, title, frame, animal, level = 1, nobody = '' }) {
    const $ = (selector) => root.querySelector(selector);
    $('[data-p-name]').textContent = name;
    // A long name of several words takes two lines, so its letters stay big.
    const words = name.split(/\s+/).map((word) => word.length);
    $('.pf-id').style.setProperty('--n', Math.max(8, name.length > 16 && words.length > 1 ? Math.max(...words, Math.ceil(name.length / 2) + 2) : name.length));
    $('[data-p-title]').textContent = title || '';
    $('[data-p-title]').hidden = !title;
    $('[data-p-frame]').className = `pf-frame${frameClass(frame)}`;
    $('[data-p-stage]').dataset.arena = animal?.g === 'sea' ? 'water' : 'land';
    $('[data-p-animal]').innerHTML = animal ? `<img class="animal-art" src="${animal.m}" alt="${esc(animal.n)}" style="${artVars(animal)}" decoding="async" />` : nobody;
    $('[data-p-level]').textContent = level;
    $('[data-p-level]').classList.toggle('is-long', level > 99);
}

// The bar under a level, and the numbers beside it.
export function drawXp(bar, text, have, need) {
    const count = (value) => Number(value || 0).toLocaleString('en-US');
    bar.firstElementChild.style.setProperty('--full', need ? Math.min(1, have / need).toFixed(3) : 1);
    text.textContent = need ? `${count(have)} / ${count(need)} XP` : 'Top level';
}
