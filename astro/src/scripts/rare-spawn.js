// The try-out /try/rare-spawn (components/RareSpawn.astro, lib/rare.mjs): seven questions, 25 seconds each. You type an animal, its photo comes,
// and the points climb from common to legendary. Nothing is saved, paid or counted.
import { ASKS, KINDS, SECONDS, SETS, SIZE, bookOf, filesFor, judge, kindOf, lineFor, pointsOf, verdict } from '../lib/rare.mjs';
import { still } from './extreme-diff-show.js';
import { sfx } from './sfx.js';
import { escapeHtml as esc, toast } from './site.js';

const box = document.querySelector('[data-rare]');
const $ = (name) => box.querySelector(`[data-${name}]`);
const views = [...box.querySelectorAll('[data-view]')];
const text = $('text');
const files = new Map();
let ladders = {}; // the examples of every question
let credits = {}; // who took the photos
let set = 0;
let turn = 0;
let round = 0;
let picks = [];
let clock = 0;
let drain = null;

const file = (name) => fetch(`/data/rare/${name}.json`).then((response) => { if (!response.ok) throw new Error(response.status); return response.json(); });
// The names that start like this, asked for as soon as somebody types. Two letters no animal starts with have no file.
function names(start) {
    if (!files.has(start)) files.set(start, fetch(`/data/rare/names/${start}.json`).then((response) => { if (response.status === 404) return { animals: [], names: [] }; if (!response.ok) throw new Error(response.status); return response.json(); }).catch((error) => { files.delete(start); throw error; }));
    return files.get(start);
}
const photo = (id) => `/images/rare/${id}.webp`;
const small = (id) => `/images/rare/s/${id}.webp`;
const again = (element, name) => { element.classList.remove(name); void element.offsetWidth; element.classList.add(name); };
function view(name) {
    box.dataset.phase = name;
    for (const one of views) one.hidden = one.dataset.view !== name;
    window.scrollTo(0, 0);
    document.querySelector('.screen')?.scrollTo(0, 0);
}

function ask() {
    const id = SETS[set][turn];
    round++;
    $('turn').textContent = `${turn + 1} of ${SIZE}`;
    $('ask').textContent = ASKS[id][0];
    $('says').textContent = '';
    $('clock').textContent = SECONDS;
    $('clock').classList.remove('last');
    text.value = '';
    $('slots').innerHTML = SETS[set].map((_, at) => { const pick = picks[at]; return pick ? `<li class="rs-${pick.kind}">${pick.photo ? `<img src="${small(pick.photo)}" width="60" height="46" alt="" />` : ''}</li>` : `<li${at === turn ? ' class="now"' : ''}></li>`; }).join('');
    view('ask');
    text.focus({ preventScroll: true }); // inside the tap, so a phone brings its keyboard
    sfx.whoosh();
    const ends = performance.now() + SECONDS * 1000;
    drain = $('drain').animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: SECONDS * 1000, fill: 'forwards' });
    let shown = SECONDS;
    clock = setInterval(() => {
        const left = Math.max(0, Math.ceil((ends - performance.now()) / 1000));
        if (!left && !judging) { done(null); return; }
        if (left === shown) return;
        shown = left;
        $('clock').textContent = left;
        if (left <= 5) { again($('clock'), 'last'); if (left) sfx.heartbeat(); }
    }, 100);
}

function no(words) {
    $('says').textContent = words;
    again($('box'), 'no');
    sfx.error();
    text.select();
}
const NOT = { pig: 'No pigs in this one. Try another.', human: 'nice try.', unknown: 'We don’t know that one. Try another.' };
text.addEventListener('input', () => { for (const start of filesFor(text.value)) names(start).catch(() => {}); });
let judging = false;
box.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const id = SETS[set][turn];
    const typed = text.value;
    const starts = filesFor(typed);
    const mine = round;
    if (!starts.length || judging) return;
    let got;
    judging = true; // what is sent before the time is up counts, also on a slow connection
    try { got = judge(id, typed, bookOf(...await Promise.all(starts.map(names)))); } catch { got = null; }
    judging = false;
    if (mine !== round) return;
    if (!got) no('No connection. Tap Go again.');
    else if (got.is !== 'yes') no(NOT[got.is] || ASKS[id][1]);
    else if (picks.some(({ name }) => name === got.name)) no('You had that one already.');
    else done(got);
});

// got: { name, looks, photo, points }, or null when the time ran out
function done(got) {
    clearInterval(clock);
    drain?.cancel();
    const mine = ++round;
    const points = got ? got.points : 0;
    picks.push({ name: got ? got.name : 'Nothing', points, photo: got?.photo || 0, kind: kindOf(points).id });
    text.blur();
    const card = $('card');
    card.classList.toggle('bare', !got?.photo);
    if (got?.photo) $('photo').src = photo(got.photo); else $('photo').removeAttribute('src');
    $('name').textContent = got ? got.name : '25 seconds, zero animals.';
    for (const part of ['line', 'looks', 'ladder', 'credit']) $(part).hidden = true;
    $('next').textContent = turn + 1 < SIZE ? 'Next' : 'See my score';
    $('next').closest('p').hidden = true;
    view('show');
    again(card, 'in');
    climb(points, mine).then(() => { if (mine === round) after(got); });
}

// The number runs up and slows down at the end. At every new kind the whole card changes color and takes a hit, each one harder.
function climb(points, mine) {
    const card = $('card');
    let stage = -1;
    const paint = (now) => {
        const next = KINDS.indexOf(kindOf(now));
        $('points').textContent = `+${now}`;
        if (next === stage) return;
        stage = next;
        card.className = card.className.replace(/ ?rs-(common|uncommon|rare|epic|legendary)/g, '');
        card.classList.add(`rs-${KINDS[next].id}`);
        $('kind').textContent = KINDS[next].name;
        [sfx.select, sfx.countdown, sfx.hit, sfx.crit, sfx.ko][next]();
        if (next) again(card, 'step');
    };
    if (still || !points) { paint(points); return Promise.resolve(); }
    const length = 450 + points * 14;
    const start = performance.now();
    return new Promise((resolve) => {
        const step = (time) => {
            if (mine !== round) { resolve(); return; }
            const part = Math.min(1, Math.max(0, time - start) / length);
            paint(Math.round(points * (1 - (1 - part) ** 2)));
            if (part < 1) requestAnimationFrame(step); else resolve();
        };
        requestAnimationFrame(step);
    });
}

function after(got) {
    $('line').textContent = got ? lineFor(kindOf(got.points).id, got.name, turn + set) : 'next one. type anything.';
    $('looks').innerHTML = got ? `<b>${got.looks.toLocaleString('en-US')}</b> look-ups on Wikipedia in November` : '';
    const steps = (ladders[SETS[set][turn]] || []).map(([name, looks, image]) => ({ name, looks, photo: image, points: pointsOf(looks) })).filter(({ name }) => name !== got?.name);
    if (got) steps.push(got);
    steps.sort((a, b) => a.points - b.points || b.looks - a.looks);
    $('ladder').innerHTML = steps.map((step, place) => `<li class="rs-${kindOf(step.points).id}${step === got ? ' you' : ''}" style="--i:${place}">${step.photo ? `<img src="${small(step.photo)}" width="46" height="36" alt="" />` : '<span></span>'}<span>${step === got ? 'You: ' : ''}${esc(step.name)}</span><strong>+${step.points}</strong></li>`).join('');
    const credit = got?.photo && credits[got.photo];
    $('credit').innerHTML = credit ? `Photo: <a href="https://commons.wikimedia.org/wiki/${encodeURIComponent(credit[2].replace(/ /g, '_'))}" target="_blank" rel="noopener">${esc(credit[0])}</a>, ${esc(credit[1])}` : '';
    for (const part of ['line', 'looks', 'ladder', 'credit']) $(part).hidden = false;
    $('next').closest('p').hidden = false;
}

function end() {
    const mine = ++round;
    const total = picks.reduce((sum, pick) => sum + pick.points, 0);
    $('verdict').textContent = verdict(total);
    $('tiles').innerHTML = picks.map((pick, place) => `<li class="rs-${pick.kind}" style="--i:${place}">${pick.photo ? `<img src="${photo(pick.photo)}" width="160" height="145" alt="" />` : '<i></i>'}<b>${esc(pick.name)}</b><strong>+${pick.points}</strong></li>`).join('');
    view('end');
    sfx.win();
    if (total >= 420) sfx.roar();
    if (still) { $('total').textContent = total; return; }
    const start = performance.now();
    const step = (time) => {
        if (mine !== round) return;
        const part = Math.min(1, Math.max(0, time - start) / 900);
        $('total').textContent = Math.round(total * (1 - (1 - part) ** 3));
        if (part < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

$('play').addEventListener('click', ask);
$('next').addEventListener('click', () => { turn++; if (turn < SIZE) ask(); else end(); });
$('more').addEventListener('click', () => { set = (set + 1) % SETS.length; turn = 0; picks = []; ask(); });
$('share').addEventListener('click', async () => {
    const total = picks.reduce((sum, pick) => sum + pick.points, 0);
    const best = [...picks].sort((a, b) => b.points - a.points)[0];
    const whole = { text: `Rare Spawn: ${total} of ${SIZE * 100}. My rarest: ${best.name.toLowerCase()} (+${best.points}). Can you beat it?`, url: location.origin + location.pathname };
    try { await navigator.share(whole); return; } catch (error) { if (error?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${whole.text}\n${whole.url}`); toast('Copied. Paste it to a friend.'); } catch { toast(whole.text); }
});
for (const [name, keep] of [['ladders', (all) => { ladders = all; }], ['credits', (all) => { credits = all; }]]) file(name).then(keep).catch(() => {});
