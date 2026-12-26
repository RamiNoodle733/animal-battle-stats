// The try-out /try/rare-spawn (components/RareSpawn.astro, lib/rare.mjs): seven questions, 25 seconds each. You type an animal, its photo comes,
// and the points climb from common to legendary. Nothing is saved, paid or counted.
import { ASKS, KINDS, SECONDS, SETS, SIZE, bookOf, findIn, keyOf, kindOf, lineFor, verdict } from '../lib/rare.mjs';
import { still } from './extreme-diff-show.js';
import { sfx } from './sfx.js';
import { escapeHtml as esc, toast } from './site.js';

const box = document.querySelector('[data-rare]');
const $ = (name) => box.querySelector(`[data-${name}]`);
const views = [...box.querySelectorAll('[data-view]')];
const text = $('text');
const loading = new Map();
const ready = new Map();
let known = null;
let set = 0;
let turn = 0;
let round = 0;
let picks = [];
let clock = 0;
let drain = null;

function load(id) {
    if (!loading.has(id)) {
        loading.set(id, fetch(`/data/rare/${id}.json`).then((response) => { if (!response.ok) throw new Error(response.status); return response.json(); })
            .then((file) => { const book = bookOf(file); ready.set(id, book); return book; }).catch((error) => { loading.delete(id); throw error; }));
    }
    return loading.get(id);
}
const photo = (id) => `/images/rare/${id}.avif`;
const again = (element, name) => { element.classList.remove(name); void element.offsetWidth; element.classList.add(name); };
function view(name) {
    box.dataset.phase = name;
    for (const one of views) one.hidden = one.dataset.view !== name;
    window.scrollTo(0, 0);
    document.querySelector('.screen')?.scrollTo(0, 0);
}

async function ask() {
    const id = SETS[set][turn];
    const mine = ++round;
    $('turn').textContent = `${turn + 1} of ${SIZE}`;
    $('ask').textContent = ASKS[id][0];
    $('says').textContent = '';
    $('clock').textContent = SECONDS;
    $('clock').classList.remove('last');
    text.value = '';
    $('slots').innerHTML = SETS[set].map((_, at) => { const pick = picks[at]; return pick ? `<li class="rs-${pick.kind}">${pick.photo ? `<img src="${photo(pick.photo)}" width="60" height="46" alt="" />` : ''}</li>` : `<li${at === turn ? ' class="now"' : ''}></li>`; }).join('');
    view('ask');
    text.focus({ preventScroll: true }); // inside the tap, so a phone brings its keyboard
    sfx.whoosh();
    try { await load(id); } catch { if (mine === round) $('says').textContent = 'No connection. Tap the gold button to try again.'; return; }
    if (mine !== round) return;
    if (SETS[set][turn + 1]) load(SETS[set][turn + 1]).catch(() => {});
    const ends = performance.now() + SECONDS * 1000;
    drain = $('drain').animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: SECONDS * 1000, fill: 'forwards' });
    let shown = SECONDS;
    clock = setInterval(() => {
        const left = Math.max(0, Math.ceil((ends - performance.now()) / 1000));
        if (left === shown) return;
        shown = left;
        $('clock').textContent = left;
        if (left <= 5) { again($('clock'), 'last'); if (left) sfx.heartbeat(); }
        if (!left) done(-1);
    }, 100);
}

function no(words) {
    $('says').textContent = words;
    again($('box'), 'no');
    sfx.error();
    text.select();
}
box.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const id = SETS[set][turn];
    const book = ready.get(id);
    if (!book) { ask(); return; }
    const typed = text.value.trim();
    if (!typed) return;
    // a name that belongs to another animal is that animal, never a slip of the finger
    const other = findIn(book, typed, true) < 0 && known?.has(keyOf(typed));
    const index = other ? -1 : findIn(book, typed);
    if (index >= 0) { done(index); return; }
    const real = other || [...ready.values()].some((more) => findIn(more, typed, true) >= 0);
    no(real ? ASKS[id][1] : 'We don’t know that one. Try another.');
});

function done(index) {
    clearInterval(clock);
    drain?.cancel();
    const mine = ++round;
    const book = ready.get(SETS[set][turn]);
    const row = index < 0 ? null : book.rows[index];
    const points = row ? row[2] : 0;
    picks.push({ name: row ? row[0] : 'Nothing', points, photo: row?.[3] || 0, kind: kindOf(points).id });
    text.blur();
    const card = $('card');
    card.classList.toggle('bare', !row?.[3]);
    if (row?.[3]) $('photo').src = photo(row[3]); else $('photo').removeAttribute('src');
    $('name').textContent = row ? row[0] : '25 seconds, zero animals.';
    for (const part of ['line', 'looks', 'ladder', 'credit']) $(part).hidden = true;
    $('next').textContent = turn + 1 < SIZE ? 'Next' : 'See my score';
    $('next').closest('p').hidden = true;
    view('show');
    again(card, 'in');
    climb(points, mine).then(() => { if (mine === round) after(book, index, row); });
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

function after(book, index, row) {
    const kind = kindOf(row ? row[2] : 0).id;
    $('line').textContent = row ? lineFor(kind, row[0], turn + set) : 'next one. type anything.';
    $('looks').innerHTML = row ? `<b>${row[1].toLocaleString('en-US')}</b> look-ups on Wikipedia last month` : '';
    const steps = [...new Set([...book.ladder, ...(index < 0 ? [] : [index])])].sort((a, b) => book.rows[a][2] - book.rows[b][2] || book.rows[b][1] - book.rows[a][1]);
    $('ladder').innerHTML = steps.map((at, place) => {
        const [name, , points, image] = book.rows[at];
        return `<li class="rs-${kindOf(points).id}${at === index ? ' you' : ''}" style="--i:${place}">${image ? `<img src="${photo(image)}" width="46" height="36" alt="" />` : '<span></span>'}<span>${at === index ? 'You: ' : ''}${esc(name)}</span><strong>+${points}</strong></li>`;
    }).join('');
    const credit = row?.[3] && book.credits[row[3]];
    $('credit').innerHTML = credit ? `Photo: <a href="https://commons.wikimedia.org/wiki/${encodeURIComponent(credit[2].replace(/ /g, '_'))}" target="_blank" rel="noopener">${esc(credit[0] || 'Wikimedia Commons')}</a>, ${esc(credit[1])}` : '';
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
load(SETS[0][0]).catch(() => {});
fetch('/data/rare/known.json').then((response) => response.json()).then((names) => { known = new Set(names.split(' ')); }).catch(() => {});
