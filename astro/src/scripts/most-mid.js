// /most-mid: how mid any animal is, and a certificate with an alpaca's name on it.
import { artVars, escapeHtml, loadAnimalIndex, searchAnimals } from './site.js';
import { measure } from './analytics.js';
import { CERTIFICATE_CSS, NAME_LINE } from '../lib/most-mid-certificate.mjs';
import { midness, ordinal, plainName, record, remark } from '../lib/most-mid.mjs';
import black from '../assets/most-mid/black.woff2?url';
import caps from '../assets/most-mid/caps.woff2?url';
import serif from '../assets/most-mid/serif.woff2?url';
import numbers from '../assets/most-mid/numbers.woff2?url';
import lean from '../assets/most-mid/serif-lean.woff2?url';
import script from '../assets/most-mid/script.woff2?url';

const page = document.querySelector('[data-mm]');
const $ = (selector) => page.querySelector(selector);
const { table, doubles } = JSON.parse(document.getElementById('mm-table').textContent);
const places = new Map(table.map((row, index) => [row[0], index + 1]));
const params = new URLSearchParams(location.search);
const touch = matchMedia('(pointer: coarse)');

async function send(words, url, what, say) {
    if (navigator.share && touch.matches) {
        try {
            await navigator.share({ text: words, url });
            measure('share', { method: 'native', content_type: what });
            return;
        } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try {
        await navigator.clipboard.writeText(words ? `${words}\n${url}` : url);
        measure('share', { method: 'copy', content_type: what });
        say('Copied.');
    } catch { say(url); }
}

/* ---------------------------------------------------------------- how mid is it */

const input = $('#mm-animal');
const found = $('#mm-found');
let animals = [];
let options = [];
let chosen = -1;
let shown = null;
const ready = loadAnimalIndex().then((list) => { animals = list.filter((animal) => places.has(animal.s)); });

function offer() {
    options = input.value.trim() ? searchAnimals(animals, input.value, 6) : [];
    chosen = options.length ? 0 : -1;
    draw();
    if (options.length) $('[data-mm-ask]').scrollIntoView({ block: 'nearest' });
}
function draw() {
    found.innerHTML = options.map((animal, index) => `<li role="option" id="mm-found-${index}" data-slug="${animal.s}" aria-selected="${index === chosen}"><img src="${animal.i}" alt="" width="44" height="38">${escapeHtml(animal.n)}</li>`).join('');
    input.setAttribute('aria-expanded', String(options.length > 0));
    if (chosen < 0) input.removeAttribute('aria-activedescendant');
    else input.setAttribute('aria-activedescendant', `mm-found-${chosen}`);
}
function show(slug) {
    const animal = animals.find((one) => one.s === slug);
    const place = places.get(slug);
    if (!animal || !place) return;
    shown = { slug, words: `${animal.n}: ${midness(place, table.length)}% mid. ${remark(slug, place, table.length)}` };
    options = [];
    chosen = -1;
    draw();
    input.value = '';
    input.blur();
    const pin = $('[data-mm-pin]');
    pin.hidden = false;
    // (a frame later, so it slides out from the middle)
    requestAnimationFrame(() => requestAnimationFrame(() => pin.style.setProperty('--at', `${((place - 0.5) / table.length) * 100}%`)));
    $('[data-mm-face]').innerHTML = `<img class="animal-art" src="${animal.m || animal.i}" alt="" style="${artVars(animal)}">`;
    $('[data-mm-score]').textContent = `${animal.n}: ${midness(place, table.length)}% mid`;
    $('[data-mm-remark]').textContent = remark(slug, place, table.length);
    $('[data-mm-record]').textContent = `${ordinal(place)} of ${table.length}. ${record(table[place - 1])}.`;
    $('[data-mm-share]').textContent = 'Send this to someone';
    $('[data-mm-answer]').hidden = false;
}
input.addEventListener('focus', () => ready.then(offer), { once: true });
input.addEventListener('input', () => ready.then(offer));
input.addEventListener('keydown', (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || !options.length) return;
    event.preventDefault();
    chosen = (chosen + step + options.length) % options.length;
    draw();
});
function pick(slug) {
    show(slug);
    $('[data-mm-answer]').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    measure('mid_lookup', { animal_slug: slug });
}
$('[data-mm-ask]').addEventListener('submit', (event) => {
    event.preventDefault();
    if (options[chosen]) pick(options[chosen].s);
});
found.addEventListener('click', (event) => {
    const option = event.target.closest('[data-slug]');
    if (option) pick(option.dataset.slug);
});
$('[data-mm-quick]').addEventListener('click', (event) => {
    const button = event.target.closest('[data-slug]');
    if (button) ready.then(() => pick(button.dataset.slug));
});
$('[data-mm-share]').addEventListener('click', (event) => {
    if (shown) send(shown.words, `${location.origin}/most-mid?animal=${shown.slug}`, 'mid_animal', (text) => { event.target.textContent = text; });
});
// (an animal that is on the site under two names is in the table under its full one)
const asked = new Map(doubles).get(params.get('animal')) || params.get('animal');
if (places.has(asked)) {
    page.dataset.for = 'animal';
    ready.then(() => show(asked));
}

/* ---------------------------------------------------------------- the certificate */

const frame = $('[data-mm-frame]');
const drawing = frame.querySelector('.mm-cert');
const nameLine = drawing.querySelector('[data-mm-name]');
const hint = drawing.querySelector('.mm-hint');
const nameBox = $('#mm-name');
const status = (text) => { $('[data-mm-status]').textContent = text; };
const currentName = () => plainName(nameBox.value).trim();

function writeName() {
    nameLine.textContent = currentName();
    hint.toggleAttribute('hidden', Boolean(nameLine.textContent));
    nameLine.setAttribute('font-size', NAME_LINE.size);
    const length = nameLine.getComputedTextLength();
    if (length > NAME_LINE.width) nameLine.setAttribute('font-size', Math.floor(NAME_LINE.size * NAME_LINE.width / length));
}
nameBox.addEventListener('input', () => { writeName(); status(''); });
$('[data-mm-form]').addEventListener('submit', (event) => { event.preventDefault(); nameBox.blur(); });
document.fonts?.load(`${NAME_LINE.size}px "MM Script"`, 'Alpaca').then(writeName, () => {});

const sentTo = plainName(params.get('alpaca')).trim();
if (sentTo) {
    page.dataset.for = 'name';
    nameBox.value = sentTo;
    $('[data-mm-title]').textContent = `Congratulations to ${sentTo}`;
    $('[data-mm-ask-title]').textContent = 'Well deserved';
    $('[data-mm-ask-why]').textContent = 'Print it, sign it for the alpaca and put it up where it can’t be eaten.';
    writeName();
}

// A phone saves pictures more than it prints.
if (touch.matches) {
    const [print, save] = [$('[data-mm-print]'), $('[data-mm-save]')];
    print.before(save);
    save.classList.add('btn-gold');
    print.classList.remove('btn-gold');
}

// Only the certificate goes on paper, however printing starts.
const sheet = document.createElement('div');
sheet.className = 'mm-print';
document.body.append(sheet);
addEventListener('beforeprint', () => sheet.append(drawing));
addEventListener('afterprint', () => frame.append(drawing));
$('[data-mm-print]').addEventListener('click', () => {
    measure('mid_certificate', { method: 'print' });
    window.print();
});

const asData = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
});
// A picture of an SVG can't reach the page's fonts, so they travel inside it.
let faces = null;
const loadFaces = () => (faces ||= Promise.all([
    ['MM Black', black, 'font-weight:700'], ['MM Caps', caps, 'font-weight:700'], ['MM Serif', serif, ''],
    ['MM Serif', numbers, 'unicode-range:U+30-39'], ['MM Serif', lean, 'font-style:italic'], ['MM Script', script, '']
].map(async ([family, url, rest]) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Font ${response.status}`);
    return `@font-face{font-family:"${family}";src:url(${await asData(await response.blob())}) format("woff2");${rest}}`;
})).then((all) => all.join('')).catch((error) => { faces = null; throw error; }));

async function picture() {
    const copy = drawing.cloneNode(true);
    const [width, height] = [2200, 1700];
    copy.setAttribute('width', width);
    copy.setAttribute('height', height);
    copy.querySelector('.mm-hint').remove();
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = `${await loadFaces()}${CERTIFICATE_CSS}`;
    copy.prepend(style);
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
    try {
        const image = new Image(width, height);
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [width, height];
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0, width, height);
        // Safari can draw the first one before its fonts are in.
        await new Promise((resolve) => setTimeout(resolve, 250));
        context.drawImage(image, 0, 0, width, height);
        return await new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No picture'))), 'image/jpeg', 0.93));
    } finally { URL.revokeObjectURL(url); }
}
$('[data-mm-save]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    status('Making the picture…');
    try {
        const name = currentName().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
        const file = new File([await picture()], `certificate-of-being-mid${name ? `-${name}` : ''}.jpg`, { type: 'image/jpeg' });
        measure('mid_certificate', { method: 'picture' });
        if (touch.matches && navigator.canShare?.({ files: [file] })) {
            try { await navigator.share({ files: [file] }); } catch (error) { if (error?.name !== 'AbortError') throw error; }
            status('');
        } else {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(file);
            link.download = file.name;
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 10000);
            status('Saved.');
        }
    } catch { status('That didn’t work here. Printing should.'); }
    button.disabled = false;
});
$('[data-mm-link]').addEventListener('click', () => {
    const name = currentName();
    const url = new URL('/most-mid', location.origin);
    if (name) url.searchParams.set('alpaca', name);
    send('', url.href, 'mid_certificate', (text) => status(text === 'Copied.' && name ? `Copied. It opens with ${name}’s certificate.` : text));
});
