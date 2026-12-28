import { weightPair } from '../lib/unit-text.mjs';
// /animal-of-the-day. Whoever opens it gets the animal of the date on their own calendar, the shape of tomorrow's, and every day
// that has been since the page began. /animal-of-the-day/2026-12-24 is the page of one day.
import { arrive } from './animal-arrives.js';
import { measure } from './analytics.js';
import { dayFrom, dayOf, keyOf, longDate, pastDate, shortDate, untilMidnight } from '../lib/animal-day.mjs';

const root = document.querySelector('[data-day-page]');
const $ = (selector) => root.querySelector(selector);
const plan = JSON.parse(document.querySelector('[data-plan]').textContent); // the days around the release: { first, from, list }
const grounds = JSON.parse(root.dataset.grounds);
const stage = $('[data-stage]');
const groundOf = (animal) => grounds[animal.at === 'water' ? 'water' : 'land'];
const picture = (animal, width) => `/images/animals/v/${animal.s}-${animal.h}-${width}.webp`;
const today = () => Math.max(plan.first, dayOf(new Date()));

// A page nobody has released for weeks asks for the whole list.
let whole = null;
const everyDay = () => (whole ||= fetch('/data/animal-of-the-day.json')
    .then((response) => { if (!response.ok) throw new Error(`animal-of-the-day ${response.status}`); return response.json(); })
    .catch((error) => { whole = null; throw error; }));
async function animalOn(day) {
    const near = plan.list[day - plan.from];
    if (near) return near;
    const { first, list } = await everyDay();
    return list[(day - first) % list.length];
}

let shown = Number(stage.dataset.day);
let now = null; // the animal on the stage
let current = today();
let turn = 0;

const write = (selector, text) => { const node = $(selector); node.textContent = text || ''; (node.matches('p') ? node : node.parentNode).hidden = !text; };
function weigh({ t }) {
    const weight = $('[data-weight]');
    weight.hidden = !t.length;
    weight.replaceChildren();
    if (!t.length) return;
    const pair = document.createElement('span');
    pair.innerHTML = weightPair(t) + '.';
    const like = document.createElement('span');
    like.textContent = t[2] + '.';
    weight.append(pair, ' ', like);
}

function sayDate() {
    for (const date of root.querySelectorAll('[data-date]')) { date.textContent = (shown === today() ? longDate : pastDate)(shown); if (date.dateTime) date.dateTime = keyOf(shown); }
    $('[data-back]').hidden = shown === today();
}
async function show(day, { sound = true } = {}) {
    const mine = turn += 1;
    let animal;
    try { animal = await animalOn(day); } catch { root.classList.remove('ad-wait'); return; } // offline: the day it was built on stays, with its date
    if (mine !== turn) return;
    const fresh = stage.dataset.slug !== animal.s;
    if (fresh) {
        const img = new Image();
        img.sizes = '(max-width: 760px) 92vw, 620px';
        img.srcset = animal.w.map((width) => `${picture(animal, width)} ${width}w`).join(', ');
        img.src = picture(animal, animal.w.at(-1));
        img.alt = animal.n;
        img.style.setProperty('--most', `${animal.w.at(-1)}px`);
        await Promise.race([img.decode().catch(() => {}), new Promise((done) => setTimeout(done, 1500))]);
        if (mine !== turn) return;
        const [small, wide] = $('.ad-day .ad-ground').children;
        small.srcset = groundOf(animal).small;
        wide.src = groundOf(animal).wide;
        $('[data-animal]').replaceChildren(img);
    }
    shown = day;
    now = animal;
    Object.assign(stage.dataset, { day, slug: animal.s, at: animal.at });
    sayDate();
    $('[data-animal]').setAttribute('aria-label', `${animal.n}, again`);
    $('[data-name]').textContent = animal.n;
    $('[data-name]').style.setProperty('--letters', animal.n.length);
    weigh(animal);
    write('[data-fact]', animal.f);
    write('[data-lives]', animal.lives);
    write('[data-eats]', animal.eats);
    write('[data-fact-2]', animal.more[0]);
    write('[data-fact-3]', animal.more[1]);
    const main = $('[data-main]');
    main.href = animal.d ? `/extreme-diff#${animal.s}` : `/compare?a=${animal.s}`;
    $('[data-stats]').href = `/stats/${animal.s}`;
    $('[data-said]').textContent = '';
    for (const one of root.querySelectorAll('[data-days] button')) one.toggleAttribute('aria-current', Number(one.dataset.on) === day);
    root.classList.remove('ad-wait');
    if (fresh) land(mine, sound);
}
const land = (mine, sound = true) => arrive({ box: stage, img: $('[data-animal] img'), words: $('[data-words]'), animal: now, sound, here: () => mine === turn });

// Tomorrow's shape, and the days that have been, the latest first.
async function around() {
    $('[data-until]').textContent = `, in ${untilMidnight(new Date())}`;
    const day = today();
    const next = await animalOn(day + 1);
    const shape = $('[data-shape]');
    if (!shape.getAttribute('src').includes(`/${next.s}-${next.h}`)) {
        shape.src = picture(next, next.w[0]);
        $('[data-next] .ad-ground img').src = groundOf(next).small;
        $('[data-next]').dataset.at = next.at;
        const clue = $('[data-clue]');
        clue.innerHTML = weightPair(next.t);
        if (next.t.length) clue.append(next.lives ? '. ' : '.');
        if (next.lives) clue.append(next.lives + '.');
    }
    const been = [];
    for (let past = day - 1; past >= Math.max(plan.first, day - 30); past -= 1) been.push(past);
    const animals = await Promise.all(been.map(animalOn));
    $('[data-days]').replaceChildren(...animals.map((animal, index) => {
        const li = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.on = been[index];
        button.toggleAttribute('aria-current', been[index] === shown);
        const img = new Image(84, 58);
        img.loading = 'lazy';
        img.src = picture(animal, animal.w[0]);
        img.alt = '';
        const date = document.createElement('small');
        date.textContent = index ? shortDate(been[index]) : 'Yesterday';
        button.append(img, animal.n, date);
        li.append(button);
        return li;
    }));
    $('[data-before]').hidden = !been.length;
}

const HOME = '/animal-of-the-day';
// Where a friend lives it can already be tomorrow, and the animal they sent is the one to show.
const named = () => { const day = dayFrom(location.hash.slice(1) || location.pathname.split('/')[2] || ''); return day >= plan.first && day <= today() + 1 ? day : null; };
const asked = () => named() ?? today();
async function start() {
    now = plan.own;
    const day = asked();
    if (day === shown) { root.classList.remove('ad-wait'); sayDate(); } else await show(day, { sound: false });
    around().catch(() => {});
}
start();
addEventListener('hashchange', () => show(asked()));

// A board that stays on overnight has the new animal in the morning.
function tick() {
    if (document.hidden) return;
    $('[data-until]').textContent = `, in ${untilMidnight(new Date())}`;
    if (today() === current) return;
    const followed = shown === current && named() === null;
    current = today();
    if (followed) show(current); else sayDate();
    around().catch(() => {});
}
setInterval(tick, 20_000);
document.addEventListener('visibilitychange', tick);

$('[data-animal]').addEventListener('click', () => { if (now) land(turn += 1); });
$('[data-days]').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    history.replaceState(null, '', `${HOME}/${keyOf(Number(button.dataset.on))}`);
    show(Number(button.dataset.on));
    $('.ad-head').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});
$('[data-back]').addEventListener('click', () => { history.replaceState(null, '', HOME); show(today()); });

$('[data-send]').addEventListener('click', async () => {
    const text = `Animal of the day: ${now.n}. ${now.f}`;
    const url = new URL(`${HOME}/${keyOf(shown)}`, location.origin).href;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ text, url }); measure('share', { method: 'native', content_type: 'animal_of_the_day' }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        $('[data-said]').textContent = 'Copied. Paste it wherever you like.';
        measure('share', { method: 'copy', content_type: 'animal_of_the_day' });
    } catch { $('[data-said]').textContent = `Copy this: ${url}`; }
});
$('[data-main]').addEventListener('click', () => measure('animal_day_play', { to: now.d ? 'extreme_diff' : 'versus' }));

const full = $('[data-full]');
full.hidden = !document.fullscreenEnabled || !matchMedia('(min-width: 761px)').matches;
full.addEventListener('click', () => { stage.requestFullscreen().catch(() => {}); measure('animal_day_board'); });
$('[data-close]').addEventListener('click', () => document.exitFullscreen().catch(() => {}));
