// Runs "Make your own" on /tier-list (components/TierMaker.astro). An animal stands on the stage and a tap on a tier puts it there; a finger or a
// mouse can carry it, too, and move whoever is on the list already. The questions and what a link means are in lib/my-tiers.mjs.
import { meant } from '../lib/animal-names.mjs';
import { ASKS, LEAST, LETTERS, MORE, between, code, empty, labelOf, linkOf, readLink, wordsOf } from '../lib/my-tiers.mjs';
import { measure } from './analytics.js';
import { answerEarly } from './early-tap.js';
import { sfx } from './sfx.js';
import { escapeHtml as esc, searchAnimals, toast } from './site.js';

const root = document.querySelector('[data-maker]');
const $ = (selector) => root.querySelector(selector);
const rows = [...root.querySelectorAll('[data-row]')];
const photo = $('[data-photo]');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const phase = () => root.dataset.phase; // play, done, or theirs: a friend's list

let list = [], all = new Map(), byCode = new Map(), coming = null;
const load = () => (coming ||= fetch('/data/random-animals.json').then((answer) => { if (!answer.ok) throw new Error(answer.status); return answer.json(); }).then((animals) => {
    list = animals;
    all = new Map(animals.map((animal) => [animal.s, animal]));
    byCode = new Map(animals.map(({ s }) => [code(s), s]));
}).catch((error) => { coming = null; throw error; }));
const picture = (animal, width) => `/images/animals/v/${animal.s}-${animal.h}-${width}.webp`;

/* ---------------------------------------------------------------- what stays on this device */

// on: the question that's open. lists: for each its six rows, who is still to come, and whether it's finished.
const KEY = 'abs:my-tiers';
function read() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* nothing kept, or not allowed to keep anything */ }
    const slugs = (some) => (Array.isArray(some) ? some.filter((slug) => typeof slug === 'string') : []);
    const lists = {};
    for (const { key } of ASKS) {
        const one = saved.lists?.[key];
        if (Array.isArray(one?.tiers) && one.tiers.length === LETTERS.length) lists[key] = { tiers: one.tiers.map(slugs), rest: slugs(one.rest), done: Boolean(one.done) };
    }
    return { on: ASKS.some(({ key }) => key === saved.on) ? saved.on : ASKS[0].key, lists };
}
const kept = read();
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* full, or not allowed */ } };

let now = null; // the list that's open: kept.lists[kept.on]
let order = []; // who was put somewhere or skipped since it opened, for Undo
let friend = null; // { ask, tiers } from somebody's link
let ready = null; // the picture as a file, once it's drawn
let run = 0; // counts up with everything that opens, so nothing late from before gets in
const placed = () => now.tiers.reduce((sum, row) => sum + row.length, 0);

/* ---------------------------------------------------------------- the stage */

function chip(slug) {
    const animal = all.get(slug), item = document.createElement('li');
    item.dataset.slug = slug;
    item.innerHTML = `<img src="${picture(animal, 128)}" srcset="${picture(animal, 128)} 128w, ${picture(animal, 256)} 256w" sizes="(max-width: 899px) 52px, 100px" width="52" height="39" alt="" title="${esc(animal.n)}" draggable="false" /><b style="--word:${Math.max(...animal.n.split(/[ -]/).map((word) => word.length), 7)}">${esc(animal.n)}</b>`;
    return item;
}
function big(animal) {
    const img = new Image();
    img.sizes = '(max-width: 899px) 70vw, 560px';
    img.srcset = animal.w.map((width) => `${picture(animal, width)} ${width}w`).join(', ');
    img.src = picture(animal, animal.w.at(-1));
    img.alt = '';
    img.draggable = false;
    return img;
}
function stand(walks = true) {
    const animal = all.get(now.rest[0]), count = placed(), done = $('[data-done]');
    $('[data-undo]').hidden = !order.length;
    $('[data-skip]').hidden = !animal;
    done.disabled = count < LEAST;
    done.classList.toggle('btn-gold', count >= LEAST);
    $('[data-hint]').textContent = !animal ? 'Tap an animal to take it out, or drag it to another tier.' : count ? `${count + 1} of ${count + now.rest.length}` : 'Tap a tier. S is the best, F is the worst.';
    $('[data-name]').textContent = animal?.n || '';
    $('[data-name]').style.setProperty('--letters', animal?.n.length || 1);
    if (!animal) return photo.replaceChildren();
    photo.replaceChildren(big(animal));
    if (walks && !still.matches) photo.animate([{ transform: 'translateX(46cqw)' }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2, .8, .3, 1)' });
    for (const slug of now.rest.slice(1, 3)) big(all.get(slug));
}

function landed(item, row) {
    item.classList.remove('wait');
    sfx.hit();
    row.classList.add('hit');
    setTimeout(() => row.classList.remove('hit'), 140);
    if (!still.matches) item.animate([{ scale: 1.5 }, { scale: 1 }], { duration: 170, easing: 'ease-out' });
}
// Where the animal itself is on the screen, inside the box of its picture. low: it stands at the bottom of it.
function seen(img, low = false) {
    const box = img.getBoundingClientRect(), [wide, high] = [img.naturalWidth || 4, img.naturalHeight || 3], fits = Math.min(box.width / wide, box.height / high);
    const [w, h] = [wide * fits, high * fits];
    return { x: box.left + (box.width - w) / 2, y: low ? box.bottom - h : box.top + (box.height - h) / 2, w, h };
}
function ghost(img, low) {
    const at = seen(img, low), copy = img.cloneNode();
    copy.className = 'tm-fly';
    copy.style.cssText = `width:${at.w}px;height:${at.h}px;transform:translate(${at.x}px, ${at.y}px)`;
    document.body.append(copy);
    return { copy, at };
}
function fly(item, row) {
    const from = photo.querySelector('img');
    if (!from?.naturalWidth) return landed(item, row);
    const { copy, at } = ghost(from, true), box = item.firstElementChild.getBoundingClientRect(), fits = Math.min(box.width / at.w, box.height / at.h);
    item.classList.add('wait');
    const to = `translate(${box.left + (box.width - at.w * fits) / 2}px, ${box.top + (box.height - at.h * fits) / 2}px) scale(${fits})`;
    copy.animate([{ transform: `translate(${at.x}px, ${at.y}px)` }, { transform: to }], { duration: 230, easing: 'cubic-bezier(.5, 0, .8, .6)', fill: 'forwards' }).finished.catch(() => {}).then(() => { copy.remove(); landed(item, row); });
}

/* ---------------------------------------------------------------- the list */

let last = 0;
// Whoever is on the stage goes into a tier. carried: a hand brought it there, so it doesn't fly.
function put(tier, at = now.tiers[tier].length, carried = false) {
    if (phase() !== 'play' || !now.rest.length || performance.now() - last < 140) return;
    last = performance.now();
    if (!placed()) measure('tiers_start', { ask: kept.on });
    const slug = now.rest.shift(), row = rows[tier], item = chip(slug);
    now.tiers[tier].splice(at, 0, slug);
    now.done = false;
    order.push(slug);
    keep();
    row.insertBefore(item, row.children[at] || null);
    if (carried || still.matches) landed(item, row.parentElement); else fly(item, row.parentElement);
    $('[data-said]').textContent = `${all.get(slug).n}: ${LETTERS[tier]}`;
    next();
}
function next() {
    if (now.rest.length) return stand();
    photo.replaceChildren();
    const mine = run;
    setTimeout(() => {
        if (mine !== run || now.rest.length) return;
        if (placed() >= LEAST) finish(true); else { more(); stand(); }
    }, still.matches ? 0 : 520);
}
function takeOut(slug) {
    now.tiers = now.tiers.map((row) => row.filter((one) => one !== slug));
    root.querySelector(`[data-row] li[data-slug="${slug}"]`)?.remove();
}
// Onto the stage: from the list, from the search, or back with Undo.
function bring(slug) {
    takeOut(slug);
    now.rest = [slug, ...now.rest.filter((one) => one !== slug)];
    keep();
    stand();
}
function undo() {
    if (phase() !== 'play' || !order.length) return;
    sfx.back();
    bring(order.pop());
}
function skip() {
    if (phase() !== 'play' || !now.rest.length) return;
    order.push(now.rest.shift());
    keep();
    sfx.tab();
    next();
}
// Ten more that aren't on it yet, any of them.
function more() {
    const have = new Set([...now.tiers.flat(), ...now.rest, ...order]), others = list.filter(({ s }) => !have.has(s));
    for (let count = 0; count < MORE && others.length; count += 1) now.rest.push(others.splice(Math.floor(Math.random() * others.length), 1)[0].s);
    keep();
}

/* ---------------------------------------------------------------- a hand can carry them */

let hand = null;
root.addEventListener('dragstart', (event) => event.preventDefault());
root.addEventListener('pointerdown', (event) => {
    if (phase() !== 'play' || event.button) return;
    const from = event.target.closest('[data-row] li') || (event.target.closest('[data-photo]') && now?.rest.length ? photo : null), img = from?.querySelector('img');
    if (img) hand = { from, img, id: event.pointerId, x: event.clientX, y: event.clientY };
});
const rowAt = (event) => document.elementFromPoint(event.clientX, event.clientY)?.closest?.('[data-maker] [data-tier]');
addEventListener('pointermove', (event) => {
    if (!hand || event.pointerId !== hand.id) return;
    const [dx, dy] = [event.clientX - hand.x, event.clientY - hand.y];
    if (!hand.copy) {
        if (Math.hypot(dx, dy) < 9) return;
        Object.assign(hand, ghost(hand.img, hand.from === photo));
        hand.from.style.opacity = '.25';
    }
    hand.copy.style.transform = `translate(${hand.at.x + dx}px, ${hand.at.y + dy}px)`;
    const over = rowAt(event);
    if (over !== hand.over) { hand.over?.classList.remove('hit'); over?.classList.add('hit'); hand.over = over; }
});
function letGo(event, counts) {
    if (!hand || event.pointerId !== hand.id) return;
    const { from, copy, over } = hand;
    hand = null;
    if (!copy) return;
    copy.remove();
    from.style.opacity = '';
    over?.classList.remove('hit');
    // The click that comes with letting go isn't one.
    const swallow = (click) => { click.stopPropagation(); click.preventDefault(); };
    addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', swallow, true), 60);
    if (!counts) return;
    const tier = over ? Number(over.dataset.tier) : -1, slug = from.dataset.slug;
    if (tier < 0) { if (slug && document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-stage]')) { sfx.back(); bring(slug); } return; }
    const others = [...rows[tier].children].filter((item) => item !== from);
    const before = others.findIndex((item) => { const box = item.getBoundingClientRect(); return event.clientX < box.left + box.width / 2; }), at = before < 0 ? others.length : before;
    if (!slug) return put(tier, at, true);
    now.tiers = now.tiers.map((row) => row.filter((one) => one !== slug));
    now.tiers[tier].splice(at, 0, slug);
    keep();
    rows[tier].insertBefore(from, others[at] || null);
    landed(from, over);
}
addEventListener('pointerup', (event) => letGo(event, true));
addEventListener('pointercancel', (event) => letGo(event, false));

/* ---------------------------------------------------------------- it's done */

const lines = (apart, who) => apart.map(({ slug, mine, theirs }) => `<br /><a href="/stats/${slug}">${esc(all.get(slug).n)}</a>. You: ${LETTERS[mine]}. ${who}: ${LETTERS[theirs]}.`).join('');
function finish(first) {
    const mine = ++run, tiers = now.tiers, top = all.get(tiers.flat()[0]), title = `My ${labelOf(kept.on)} animals`;
    now.done = true;
    keep();
    show('done', title);
    history.replaceState(history.state, '', `${location.pathname}${linkOf(kept.on, tiers)}`);
    $('[data-one]').href = top.d ? `/extreme-diff#${top.s}` : `/compare?a=${top.s}`;
    $('[data-one-photo]').src = picture(top, 256);
    $('[data-one-name]').textContent = top.n;
    // Our own list is by fighting power, so only that question can be held against it. It stands on this page.
    const numbers = $('[data-numbers]'), said = $('[data-friend]');
    numbers.hidden = kept.on !== 'strongest';
    if (!numbers.hidden) {
        const { both, same, apart } = between(tiers, [...document.querySelectorAll('.tier-board .tier-row')].map((row) => [...row.querySelectorAll('a[href^="/stats/"]')].map((link) => link.pathname.split('/').pop())));
        numbers.innerHTML = `<b>Our ranking agrees with you on ${same} of ${both}.</b>${apart.length ? `It goes by fighting power.${lines(apart, 'Our ranking')}` : 'Nothing to fight about.'}`;
    }
    said.hidden = friend?.ask !== kept.on;
    if (!said.hidden) {
        const { both, same, apart } = between(tiers, friend.tiers);
        said.hidden = !both;
        said.innerHTML = `<b>You and your friend agree on ${same} of ${both}.</b>${same === both ? 'Suspicious.' : apart.length ? `Sort this out:${lines(apart, 'Your friend')}` : 'Nothing to fight about.'}`;
    }
    ready = null;
    const width = placed() > 70 ? 128 : 256;
    import('./tier-picture.js').then(({ draw }) => draw({ title, tiers: tiers.map((row) => row.map((slug) => ({ name: all.get(slug).n, src: picture(all.get(slug), width) }))) })).then((file) => { if (mine === run) ready = file; }).catch(() => {});
    if (!first) return;
    measure('tiers_finish', { ask: kept.on, animals: placed() });
    sfx.impact();
    $('[data-title]').focus({ preventScroll: true });
}

function show(which, title) {
    root.dataset.phase = which;
    $('[data-title]').textContent = title;
    $('[data-end]').hidden = which !== 'done';
    $('[data-theirs]').hidden = which !== 'theirs';
    $('[data-finder]').hidden = true;
    for (const button of root.querySelectorAll('[data-tier] > button')) button.tabIndex = which === 'play' ? 0 : -1;
    for (const button of root.querySelectorAll('[data-ask]')) button.setAttribute('aria-pressed', String(button.dataset.ask === kept.on));
    // Under a finished list they are the way to the next one.
    if (which === 'done') $('[data-another]').append($('[data-asks]')); else $('.tm-head').prepend($('[data-title]'), $('[data-asks]'));
    $('[data-asks]').hidden = which === 'theirs';
    scrollTo(0, 0);
    document.querySelector('main').scrollTop = 0;
}
const draw = (tiers) => rows.forEach((row, tier) => row.replaceChildren(...tiers[tier].map(chip)));
function play() {
    run += 1;
    show('play', 'Animal tier list maker');
    if (location.hash !== '#make') history.replaceState(history.state, '', `${location.pathname}#make`);
    stand(false);
}
function start(ask) {
    kept.on = ask;
    now = kept.lists[ask] ||= { tiers: empty(), rest: [...ASKS.find(({ key }) => key === ask).animals], done: false };
    now.tiers = now.tiers.map((row) => row.filter((slug) => all.has(slug)));
    now.rest = now.rest.filter((slug) => all.has(slug));
    order = [];
    draw(now.tiers);
    if (placed() >= LEAST && (now.done || !now.rest.length)) return finish(false);
    if (!now.rest.length) more();
    keep();
    play();
}
function theirs() {
    run += 1;
    draw(friend.tiers);
    show('theirs', `A friend’s ${labelOf(friend.ask)} animals`);
}

// The page has come up with this address, or gone to it (components/TierMaker.astro).
export async function open() {
    try { await load(); } catch { return toast('That didn’t load. Try again.'); }
    const link = readLink(location.hash, (one) => byCode.get(one)), mine = link && kept.lists[link.ask];
    if (link && !(mine && linkOf(link.ask, mine.tiers) === linkOf(link.ask, link.tiers))) { friend = link; theirs(); }
    else start(link?.ask || ASKS.find(({ key }) => location.hash === `#make-${key}`)?.key || kept.on);
    answerEarly(root);
}

/* ---------------------------------------------------------------- hands */

$('[data-board]').addEventListener('click', (event) => {
    const row = event.target.closest('[data-tier]');
    if (phase() !== 'play' || !row || !now) return;
    if (now.rest.length) return put(Number(row.dataset.tier));
    const slug = event.target.closest('[data-slug]')?.dataset.slug;
    if (slug) { sfx.back(); bring(slug); }
});
$('[data-undo]').addEventListener('click', undo);
$('[data-skip]').addEventListener('click', skip);
$('[data-done]').addEventListener('click', () => finish(true));
$('[data-change]').addEventListener('click', play);
$('[data-more]').addEventListener('click', () => { if (!now.rest.length) more(); play(); });
$('[data-over]').addEventListener('click', () => { delete kept.lists[kept.on]; friend = null; sfx.back(); start(kept.on); });
$('[data-asks]').addEventListener('click', (event) => { const ask = event.target.closest('[data-ask]')?.dataset.ask; if (ask && now) { sfx.tab(); start(ask); } });
$('[data-mine]').addEventListener('click', () => {
    // The same animals, but not in the order that tells what the friend said.
    const mine = kept.lists[friend.ask] ||= { tiers: empty(), rest: [], done: false }, have = new Set(mine.tiers.flat());
    mine.rest = friend.tiers.flat().filter((slug) => !have.has(slug)).sort((a, b) => (code(a) < code(b) ? -1 : 1));
    mine.done = !mine.rest.length;
    start(friend.ask);
});

const finder = $('[data-finder]'), find = $('[data-find]');
let matches = [];
function look() {
    const text = find.value.trim(), have = new Set(now.tiers.flat());
    matches = text ? meant(list.map((animal, r) => ({ n: animal.n, s: animal.s, r, animal })), text, searchAnimals).slice(0, 5).map(({ animal }) => animal) : [];
    $('[data-found]').innerHTML = matches.map((animal) => `<button type="button" data-in="${animal.s}"><img src="${picture(animal, 128)}" width="46" height="36" alt="" />${esc(animal.n)}${have.has(animal.s) ? ' (on your list)' : ''}</button>`).join('') || (text ? '<p>We don’t have that one.</p>' : '');
}
function shut() { finder.hidden = true; find.value = ''; }
function pick(slug) { shut(); sfx.tab(); bring(slug); }
$('[data-add]').addEventListener('click', () => { finder.hidden = false; look(); find.focus(); });
$('[data-shut]').addEventListener('click', shut);
find.addEventListener('input', look);
find.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && matches[0]) { event.preventDefault(); pick(matches[0].s); }
    if (event.key === 'Escape') shut();
});
$('[data-found]').addEventListener('click', (event) => { const slug = event.target.closest('[data-in]')?.dataset.in; if (slug) pick(slug); });

$('[data-share]').addEventListener('click', async () => {
    const text = wordsOf(kept.on, now.tiers, (slug) => all.get(slug).n), url = `${location.origin}${location.pathname}${linkOf(kept.on, now.tiers)}`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        // With a picture the address goes into the words: some apps drop it otherwise.
        const whole = ready && navigator.canShare?.({ files: [ready] }) ? { files: [ready], text: `${text}\n${url}` } : { text, url };
        try { await navigator.share(whole); measure('share', { method: 'native', content_type: 'my_tiers' }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Copied. Paste it to a friend.'); measure('share', { method: 'copy', content_type: 'my_tiers' }); } catch { toast(url); }
});
$('[data-save]').addEventListener('click', () => {
    if (!ready) return toast('The picture is still being drawn. Try again in a second.');
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(ready), download: ready.name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    measure('share', { method: 'picture', content_type: 'my_tiers' });
});
addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || phase() !== 'play' || !now || !root.checkVisibility() || event.target.closest?.('input, textarea, select, dialog, [contenteditable]')) return;
    const key = event.key.toLowerCase(), tier = /^[1-6]$/.test(key) ? key - 1 : LETTERS.indexOf(key.toUpperCase());
    if (tier >= 0) put(tier);
    else if (key === 'backspace') undo();
    else return;
    event.preventDefault();
});
