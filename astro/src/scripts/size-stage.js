// The picture of /animal-size-comparison: puts animals in and takes them out, and zooms so that everybody still fits. Where
// each one stands is worked out in lib/line-up.mjs, the same as for the picture the page opens with.
import { besideFor, bySize, BOXES, feet, lineUp, metres } from '../lib/line-up.mjs';
import { figureHtml, picture, placeStyle, rowHtml } from '../lib/size-html.mjs';
import { heft, still, thud } from './animal-arrives.js';
import { sizeGround } from './size-ground.js';
import { answerFirst } from './answer-first.js';
import { answerEarly } from './early-tap.js';
import { measure } from './analytics.js';
import { options, otherNames } from './animal-options.js';
import { toast } from './site.js';
import { sfx } from './sfx.js';

const MOST = 13; // more than that, and nobody can be read any more
const root = document.querySelector('[data-sizes]');
const $ = (selector) => root.querySelector(selector);
const stage = $('[data-stage]'), line = $('[data-line]'), rows = $('[data-rows]'), find = $('[data-find]'), found = $('[data-found]');
const ground = sizeGround(stage);
const boxes = Object.fromEntries(root.dataset.tall.split(' ').map((one) => [one[0], { ...BOXES[one[0]], h: Number(one.slice(1)) }]));
const wide = matchMedia('(min-width: 941px)'), middle = matchMedia('(min-width: 561px)');
const key = () => (wide.matches ? 'l' : middle.matches ? 'm' : 's');

let me; // centimetres, only here in the page
let shown = [...line.querySelectorAll('[data-one]')].map((item) => item.dataset.one).filter((slug) => slug !== 'person');
const opened = shown.join();
const typed = new Set(); // the ones somebody asked for by name
let last = null; // everybody's place in the picture on screen

let all = null;
const load = () => (all ||= fetch('/data/animal-sizes.json').then((response) => { if (!response.ok) throw new Error(`animal-sizes ${response.status}`); return response.json(); })
    .then((list) => new Map(list.map((one) => [one.s, one])))
    .catch((error) => { all = null; throw error; }));
const oops = (text = '') => { $('[data-oops]').textContent = text; $('[data-oops]').hidden = !text; };
const say = (text) => { $('[data-said]').textContent = text; };

const placed = (list) => { const ups = Object.entries(boxes).map(([name, box]) => [name, lineUp(list, box).places]); return list.map((_, i) => Object.fromEntries(ups.map(([name, places]) => [name, places[i]]))); };
const idOf = (one) => one.s || 'person';

// Everybody goes from the old place to the new one as one picture that zooms.
function zoom(item, from, to, unit) {
    const move = (element, dx, dy, scale) => element?.animate([{ transform: `translate(${dx * unit}px, ${dy * unit}px) scale(${scale})` }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.3, .9, .25, 1)' });
    move(item.querySelector('.sz-pic'), from.px - to.px, from.y - to.y, from.pw / to.pw);
    move(item.querySelector('.sz-tag'), from.x + from.w / 2 - to.x - to.w / 2, from.y - to.y, 1);
    item.querySelector('.sz-line')?.animate([{ transform: `translate(${(from.x + (from.w - from.line) / 2 - to.x - (to.w - to.line) / 2) * unit}px, ${(from.y - to.y) * unit}px) scaleX(${from.line / to.line})` }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.3, .9, .25, 1)' });
}

// A new one comes the way it moves: it swims or flies in, or drops onto the ground as heavily as it is.
function comes(item, one, to, unit) {
    const pic = item.querySelector('.sz-pic'), tag = item.querySelector('.sz-tag'), weight = heft(one.kg), wait = last?.size > 1 ? 260 : 0;
    const box = boxes[key()];
    let there;
    if (one.at === 'land') {
        there = 230 + 90 * weight;
        pic.animate([{ transform: `translateY(${-to.y * unit}px)` }, { transform: 'none' }], { duration: there, delay: wait, easing: 'cubic-bezier(.45, 0, .9, .55)', fill: 'backwards' });
        pic.animate([{ transform: 'none' }, { transform: `scale(${1.015 + 0.05 * weight}, ${0.98 - 0.09 * weight})`, easing: 'ease-out' }, { transform: 'none' }], { duration: 170 + 140 * weight, delay: wait + there });
    } else {
        there = 420 + 240 * weight;
        pic.animate([{ transform: `translate(${(box.w - to.px) * unit}px, ${one.at === 'air' ? -to.y * unit * 0.6 : 0}px)` }, { transform: 'none' }], { duration: there, delay: wait, easing: 'cubic-bezier(.2, .7, .3, 1)', fill: 'backwards' });
    }
    for (const part of [tag, item.querySelector('.sz-line')]) part?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: wait + there, fill: 'backwards' });
    if (one.at === 'land') setTimeout(() => thud(weight, line), wait + there); else setTimeout(() => (one.at === 'water' ? sfx.whoosh() : sfx.back()), wait);
}

// How much of the screen the header and the menu at the bottom cover.
const covered = () => { const { scrollMarginTop, scrollMarginBottom } = getComputedStyle(root); return [parseFloat(scrollMarginTop) || 0, parseFloat(scrollMarginBottom) || 0]; };
// The whole picture on the screen, also when somebody has scrolled down to the search.
function inSight() {
    const { top } = stage.getBoundingClientRect(), [header] = covered();
    if (top < header) scrollBy({ top: top - header, behavior: still.matches ? 'auto' : 'smooth' });
}

// The picture stays in the address, so a reload, the way back from a fight and a copied address all bring it again. The words
// further down are about the animals the page opens with: they go as soon as one of those is gone.
function keep() {
    const now = shown.join(), hash = now === opened ? '' : `#${now || 'person'}`;
    if (location.hash !== hash) history.replaceState(history.state, '', `${location.pathname}${location.search}${hash}`); // Safari allows 100 in 30 seconds
    const here = opened.split(',').every((slug) => shown.includes(slug));
    for (const part of root.querySelectorAll('[data-about]')) part.hidden = !here;
}

function draw(map, { fresh = '', calm = false } = {}) {
    const animals = shown.map((slug) => map.get(slug)), list = bySize([besideFor(animals, me), ...animals]);
    const places = placed(list), now = key(), unit = stage.clientWidth / boxes[now].w, moves = !calm && !still.matches;
    const items = new Map([...line.children].filter((item) => !item.dataset.gone).map((item) => [item.dataset.one, item]));
    const next = new Map();
    let before = null;
    list.forEach((one, i) => {
        const id = idOf(one), sort = one.thing || 'one';
        let item = items.get(id);
        const was = last?.get(id);
        // The person is another one with every new height, and makes room for a tennis ball among small animals.
        if (!item || (one.person && (item.said !== one.sizes[0] || item.sort !== sort))) {
            const made = document.createElement('template');
            made.innerHTML = figureHtml(one, places[i]);
            const other = made.content.firstElementChild;
            if (item) item.replaceWith(other);
            item = other;
            item.said = one.sizes[0]; item.sort = sort;
        } else item.style.cssText = placeStyle(places[i]);
        items.delete(id);
        if (before ? before.nextElementSibling !== item : line.firstElementChild !== item) { if (before) before.after(item); else line.prepend(item); }
        before = item;
        next.set(id, places[i][now]);
        if (!moves) return;
        if (id === fresh) comes(item, one, places[i][now], unit); else if (was) zoom(item, was, places[i][now], unit);
    });
    for (const item of items.values()) {
        item.dataset.gone = '';
        if (!moves) { item.remove(); continue; }
        item.inert = true;
        item.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, fill: 'forwards' }).finished.finally(() => item.remove());
    }
    last = next;
    keep();
    rows.innerHTML = list.map(rowHtml).join('');
    choose('');
    const [a, b] = shown;
    const fight = $('[data-fight]');
    fight.hidden = shown.length !== 2;
    if (b) fight.href = `/compare?a=${a}&b=${b}`;
    $('[data-clear]').hidden = !shown.length;
    $('[data-note]').hidden = !list.some((one) => one.line);
    stage.toggleAttribute('data-sea', animals.length > 0 && animals.every((one) => one.at === 'water'));
    ground();
}

let added = 0;
async function add(slug, { any = false } = {}) {
    const map = await load(), one = map.get(slug);
    if (!one) return;
    if (!any) typed.add(slug);
    if (shown.includes(slug)) { inSight(); choose(slug); return; }
    // In a full picture a random one takes the place of the oldest that nobody asked for by name.
    const gives = shown.length >= MOST && any ? shown.find((each) => !typed.has(each)) : '';
    if (shown.length >= MOST && !gives) { toast('That’s as many as fit in one picture. Take one out first.'); return; }
    oops();
    shown = [...shown.filter((each) => each !== gives), slug];
    inSight();
    draw(map, { fresh: slug });
    say(`${one.name}, ${one.sizes[root.dataset.unit === 'm' ? 0 : 1]}, is in the picture.`);
    added += 1;
    if (added === 1 || added === 5) measure('size_add', { how_many: added, page: root.dataset.sizes || 'all' });
}
async function takeOut(slug) {
    const map = await load();
    shown = shown.filter((each) => each !== slug);
    oops();
    sfx.back();
    draw(map);
    say(`${map.get(slug).name} is out of the picture.`);
}
const safely = (work) => (...given) => work(...given).catch(() => oops('That didn’t load. Check your connection and try again.'));

// Tapped: the others step back, and it can be taken out.
function choose(slug) {
    const on = slug && stage.dataset.on !== slug ? slug : '';
    if (on) stage.dataset.on = on; else delete stage.dataset.on;
    for (const item of line.children) item.classList.toggle('is-on', item.dataset.one === on);
    const bar = $('[data-bar]'), item = on && line.querySelector(`[data-one="${on}"]`);
    bar.hidden = !on;
    if (!on) return;
    $('[data-bar-name]').textContent = item.querySelector('b').textContent;
    $('[data-bar-size]').innerHTML = item.querySelector('small').innerHTML;
    $('[data-bar-page]').href = `/stats/${on}`;
    // The bar never lies on the animal it is about, nor behind the menu.
    const { top, height } = stage.getBoundingClientRect(), [header, menu] = covered();
    bar.toggleAttribute('data-low', last.get(on).y === Math.min(...[...last.values()].map((place) => place.y)));
    bar.style.setProperty('--under', `${Math.max(0, Math.round(Math.max(top, header) + height + menu - innerHeight))}px`);
}
stage.addEventListener('click', (event) => {
    const pic = event.target.closest('[data-pick]');
    if (pic) { sfx.select(); choose(pic.dataset.pick); if (stage.dataset.on) inSight(); } else if (event.target.closest('[data-bar-out]')) safely(takeOut)(stage.dataset.on); else if (!event.target.closest('[data-bar]')) choose('');
});
rows.addEventListener('click', (event) => { const out = event.target.closest('[data-out]'); if (out) safely(takeOut)(out.dataset.out); });

// ---------------------------------------------------------------- finding one
let matches = [];
// The suggestions come up from behind the menu at the bottom, or from behind a phone's keyboard.
function reach(element) {
    const view = window.visualViewport, open = view && view.height < innerHeight - 120;
    const under = element.getBoundingClientRect().bottom + 8 - (open ? view.offsetTop + view.height : innerHeight - covered()[1]);
    if (under > 0) scrollBy({ top: under, behavior: still.matches ? 'auto' : 'smooth' });
}
const look = safely(async () => {
    const text = find.value.trim();
    if (!text) { matches = []; found.hidden = true; found.replaceChildren(); return; }
    const [map, names] = await Promise.all([load(), otherNames()]);
    if (find.value.trim() !== text) return;
    matches = options([...map.values()], names, text, 8);
    found.hidden = false;
    if (!matches.length) { found.textContent = `No animal called “${text}” here.`; reach(found); return; }
    found.replaceChildren(...matches.map((one) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.add = one.s;
        const img = new Image(44, 42);
        img.src = picture(one, one.widths[0]);
        img.alt = '';
        button.append(img, one.name);
        return button;
    }));
    found.scrollLeft = 0;
    reach(found);
});
function pick(slug) {
    find.value = '';
    found.hidden = true;
    find.blur(); // the keyboard makes room for the picture
    safely(add)(slug);
}
find.addEventListener('focus', () => load().catch(() => {}), { once: true });
find.addEventListener('input', look);
find.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && matches[0] && find.value.trim()) { event.preventDefault(); pick(matches[0].s); }
    if (event.key === 'Escape') { find.value = ''; look(); }
});
found.addEventListener('click', (event) => { const button = event.target.closest('[data-add]'); if (button) pick(button.dataset.add); });

// Any of them that one can see next to the biggest one here.
let bag = [];
$('[data-random]').addEventListener('click', safely(async () => {
    const map = await load(), biggest = Math.max(100, ...shown.map((slug) => Math.max(map.get(slug).w, map.get(slug).h)));
    const fits = (one) => !shown.includes(one.s) && Math.max(one.w, one.h) >= biggest * 0.07;
    let next = bag.findIndex(fits);
    if (next < 0) { bag = [...map.values()].map((one) => [Math.random(), one]).sort((a, b) => a[0] - b[0]).map(([, one]) => one); next = bag.findIndex(fits); }
    const [one] = bag.splice(next, 1);
    await add(one.s, { any: true });
}));

// ---------------------------------------------------------------- units, height, empty, share
for (const button of root.querySelectorAll('[data-unit-btn]')) {
    const paint = () => button.setAttribute('aria-pressed', String(button.dataset.unitBtn === root.dataset.unit));
    paint();
    button.addEventListener('click', () => { root.dataset.unit = button.dataset.unitBtn; root.querySelectorAll('[data-unit-btn]').forEach((each) => each.setAttribute('aria-pressed', String(each === button))); });
}
const you = $('[data-you]');
you.value = 175; // a browser keeps the last one through a reload
let waiting = false;
you.addEventListener('input', () => {
    me = Number(you.value);
    $('[data-you-says] .u-m').textContent = metres(me);
    $('[data-you-says] .u-f').textContent = feet(me);
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(safely(async () => { const map = await load(); waiting = false; draw(map, { calm: true }); }));
});
$('[data-clear]').addEventListener('click', safely(async () => { const map = await load(); shown = []; typed.clear(); oops(); sfx.back(); draw(map); say('Only the person is left.'); }));
$('[data-share]').addEventListener('click', async () => {
    const link = `${location.origin}${shown.join() === opened ? location.pathname : `/animal-size-comparison${shown.length ? `#${shown.join()}` : ''}`}`;
    const names = [...line.querySelectorAll('[data-pick]')].map((pic) => pic.closest('li').querySelector('b').textContent);
    const text = names.length ? `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''} next to a person, to scale` : 'Animals next to a person, to scale';
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ text, url: link }); measure('share', { method: 'native', content_type: 'sizes' }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(`${text}\n${link}`); toast('Link copied'); measure('share', { method: 'copy', content_type: 'sizes' }); } catch { toast(link); }
});
$('[data-fight]').addEventListener('click', () => measure('size_fight'));

// ---------------------------------------------------------------- the start
// Remember where everybody stands, for the next zoom.
const read = (item, name) => { const value = (letter) => Number(item.style.getPropertyValue(`--${letter}${name}`)); return { px: value('x'), pw: value('w'), ph: value('h'), y: value('y'), x: value('t'), w: value('u'), line: value('l') }; };
const remember = () => { last = new Map([...line.children].filter((item) => !item.dataset.gone).map((item) => [item.dataset.one, read(item, key())])); };
remember();
for (const query of [wide, middle]) query.addEventListener('change', remember);
// Somebody's own picture, from its link: /animal-size-comparison#moose,elk
async function fromLink() {
    const map = await load(), asked = decodeURIComponent(location.hash.slice(1)), list = [...new Set(asked.split(','))].filter((slug) => map.has(slug)).slice(0, MOST);
    if (list.length || asked === 'person') { shown = list; draw(map, { calm: true }); }
}
addEventListener('hashchange', () => fromLink().catch(() => {}));
if (location.hash.length > 1) {
    fromLink().catch(() => {}).finally(() => { root.classList.remove('is-coming'); ground(); });
} else {
    ground();
    const idle = window.requestIdleCallback || ((work) => setTimeout(work, 1200));
    addEventListener('load', () => idle(() => load().catch(() => {})), { once: true });
}
answerFirst(root, '[data-random], [data-add], [data-out], [data-bar-out], [data-clear]');
answerEarly(root);
