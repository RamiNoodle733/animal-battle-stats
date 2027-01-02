import { COUNTED } from '../lib/counted.mjs';
import { allowed, certificate, shareMessage, standings } from '../lib/ja-mid.mjs';
import { loadAnimalIndex, loadMoreAnimals } from './site.js';
import { measure } from './analytics.js';
import { inPhrases } from './ja-phrases.js';
import { offerMidPost } from './post-on-x.js';
import { sfx } from './sfx.js';
import copy from '../../../data/tongues/small/ja-mid.json';
import award from '../../../data/most-mid.json';

COUNTED.add('ja_mid_start');
COUNTED.add('ja_mid_more');
const root = document.querySelector('.jm');
const $ = selector => root.querySelector(selector);
const screen = root.closest('.screen');
const input = $('input');
const status = $('[data-status]');
const list = $('#jm-list');
const share = $('[data-share]');
const rows = new Map(standings(award.table).map(row => [row.slug, row]));
// The featured animals can open even before the search indexes arrive.
const featured = new Map([...root.querySelectorAll('[data-portrait]')].map(({ dataset }) =>
    [dataset.pick, { n: dataset.name, m: dataset.portrait }]));
const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
const details = { tongue: 'ja', content_type: 'ja_mid' };
let pending, ticket = 0, started = false, frame, current, picture;
// A certificate only goes to the animal somebody meant. People try themselves too, and "ヒト" is no camel and no starfish.
const PEOPLE = new Set(['人', '人間', '人類', 'ヒト', 'ニンゲン']);
const kana = text => text.trim().replace(/[ぁ-ゖ]/g, letter => String.fromCharCode(letter.charCodeAt(0) + 96));

async function load() {
    const [first, more, { default: book }, { makeTongue }] = await Promise.all([
        loadAnimalIndex(), loadMoreAnimals('ja'), import('../../../data/tongues/ja.json'), import('../lib/tongue-finder.mjs')
    ]);
    if (!first.length || !more.length) throw new Error('Incomplete roster');
    const animals = first.map(a => ({ ...a, en: a.n, n: book.names[a.s].name })).concat(more);
    const bySlug = new Map(animals.map(a => [a.s, a]));
    const { lookUp } = makeTongue(animals.filter(a => allowed(a.s)), book, 'ja');
    return { bySlug, lookUp };
}

function ready() {
    return pending ||= load().catch(error => { pending = null; throw error; });
}

function reveal(result) {
    cancelAnimationFrame(frame);
    const seal = $('[data-stamp]');
    seal.hidden = true;
    seal.textContent = result.seal;
    const start = performance.now();
    function tick() {
        const t = quiet ? 1 : Math.min(1, (performance.now() - start) / 540);
        $('[data-total]').textContent = Math.round(result.percent * (1 - (1 - t) ** 3));
        if (t < 1) { frame = requestAnimationFrame(tick); return; }
        seal.hidden = false;
        if (!quiet) seal.animate([{ scale: 1.5, opacity: 0 }, { scale: .92 }, { scale: 1 }], 220);
        sfx.impact();
    }
    tick();
}

function reset() {
    input.value = '';
    list.replaceChildren();
    status.textContent = '';
    $('[data-sent]').textContent = '';
    $('textarea').hidden = true;
}

async function preparePicture(result, photoUrl) {
    try {
        const { pictureOf } = await import('./ja-mid-picture.js');
        if (current !== result) return;
        const file = await pictureOf(result, photoUrl);
        if (current === result) picture = file;
    } catch { /* The original text share works even if a photo or JPEG fails. */ }
}

function show(row, animal, linked) {
    reset();
    const result = certificate(row, animal.n, copy);
    current = result;
    picture = null;
    $('article').dataset.animal = result.slug;
    if (!linked) {
        measure(started ? 'ja_mid_more' : 'ja_mid_start', details);
        started = true;
        if (new URLSearchParams(location.search).has('animal')) history.replaceState(null, '', location.pathname + '?animal=' + result.slug);
    }
    $('[data-intro]').hidden = true;
    $('[data-result]').hidden = false;
    const photo = new Image();
    photo.alt = '';
    photo.dataset.photo = '';
    photo.src = animal.m;
    $('[data-photo]').replaceWith(photo);
    $('#jm-name').textContent = result.name;
    $('#jm-name').style.setProperty('--fit', 80 / result.name.length + 'cqw');
    $('[data-record]').textContent = result.record;
    $('[data-rank]').textContent = result.rank;
    $('[data-later]').hidden = !row.later;
    inPhrases($('[data-line]'), result.line);
    offerMidPost(share, result.words, result.slug, copy.post);
    screen.scrollTop = 0;
    $('article').focus({ preventScroll: true });
    reveal(result);
    preparePicture(result, photo.src);
}

async function pick(slug, linked = false) {
    if (!allowed(slug)) return;
    const id = ++ticket;
    input.blur();
    if (featured.has(slug)) {
        show(rows.get(slug), featured.get(slug), linked);
        return;
    }
    status.textContent = copy.loading;
    try {
        const { bySlug } = await ready();
        if (ticket !== id) return;
        const animal = bySlug.get(slug);
        if (!animal) { status.textContent = copy.empty; return; }
        if (!rows.has(slug)) {
            status.textContent = copy.counting;
            const { enter } = await import('../lib/ja-mid-count.mjs');
            const row = await enter(animal, award.table, JSON.parse(root.dataset.chances), bySlug, n => {
                if (ticket !== id) return;
                status.textContent = copy.counting + ' ' + n + '/' + award.animals;
                return new Promise(resolve => requestAnimationFrame(resolve));
            });
            rows.set(slug, row);
        }
        if (ticket === id) show(rows.get(slug), animal, linked);
    } catch {
        if (id === ticket) status.textContent = copy.error;
    }
}

async function suggest(submit) {
    const id = ++ticket;
    list.replaceChildren();
    status.textContent = '';
    if (!input.value.trim()) { if (submit) input.focus(); return; }
    status.textContent = copy.loading;
    try {
        const { lookUp } = await ready();
        if (id !== ticket) return;
        const typed = kana(input.value);
        const { found, sure } = PEOPLE.has(typed) ? { found: [] } : lookUp(input.value, true);
        const meant = sure || found.find(animal => kana(animal.n).includes(typed));
        status.textContent = found.length && (meant || !submit) ? '' : copy.empty;
        if (submit && meant) return pick(meant.s);
        for (const animal of found.slice(0, 8)) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn';
            button.dataset.pick = animal.s;
            button.append(Object.assign(new Image(), { src: animal.i, alt: '' }), animal.n);
            list.append(button);
        }
    } catch {
        if (id === ticket) status.textContent = copy.error;
    }
}

input.addEventListener('input', () => suggest(false));
input.addEventListener('focus', () => {
    $('.jm-ask').scrollIntoView({ block: 'start' });
    ready().catch(() => { status.textContent = copy.error; });
});
$('form').addEventListener('submit', event => { event.preventDefault(); suggest(true); });
root.addEventListener('click', event => {
    const button = event.target.closest('[data-pick]');
    if (button) pick(button.dataset.pick);
});
$('[data-again]').addEventListener('click', () => {
    ++ticket;
    current = picture = null;
    cancelAnimationFrame(frame);
    reset();
    $('[data-result]').hidden = true;
    $('[data-intro]').hidden = false;
    if (new URLSearchParams(location.search).has('animal')) history.replaceState(null, '', location.pathname);
    input.focus();
});
share.addEventListener('click', async () => {
    const { url, text } = shareMessage(current, location.origin);
    measure('share', details);
    let message = { text: current.words, url };
    try {
        if (picture && navigator.canShare?.({ files: [picture] })) message = { files: [picture], text };
    } catch { /* Some in-app browsers cannot check file support. */ }
    try { await navigator.share(message); return; } catch (error) { if (error?.name === 'AbortError') return; }
    try {
        await navigator.clipboard.writeText(text);
        $('[data-sent]').textContent = copy.copied;
    } catch {
        const area = $('textarea');
        area.hidden = false;
        area.value = text;
        area.select();
    }
});

const requested = new URLSearchParams(location.search).get('animal');
if (requested) pick(requested, true);
