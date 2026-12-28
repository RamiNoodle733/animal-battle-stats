import { weightPair } from '../lib/unit-text.mjs';
// Runs /animal-wheel (components/AnimalWheel.astro). Twelve animals stand on the wheel; while it is fast, twelve others take their places at
// the bottom, so every spin draws from all of them. The rules are in lib/wheel.mjs.
import { meant } from '../lib/animal-names.mjs';
import { OWN_MOST, colors, deal, goal, linkOf, mod, readOwn, sizeOn, under } from '../lib/wheel.mjs';
import { measure } from './analytics.js';
import { arrive, still } from './animal-arrives.js';
import { answerEarly } from './early-tap.js';
import { sfx } from './sfx.js';
import { escapeHtml as esc, searchAnimals, toast } from './site.js';

const root = document.querySelector('[data-wheel]');
const $ = (selector) => root.querySelector(selector);
const disc = $('[data-disc]'), pointer = $('[data-pointer]'), button = $('[data-spin]'), label = $('[data-label]'), got = $('[data-got]');
const grounds = JSON.parse(root.dataset.grounds);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, still.matches ? 0 : ms));

let on = [...disc.children].map((item) => ({ s: item.dataset.slug })); // who stands on the wheel
let list = [];
let all = new Map();
let facts = {};
const read = (name) => fetch(`/data/${name}.json`).then((answer) => { if (!answer.ok) throw new Error(`${name} ${answer.status}`); return answer.json(); });
let coming = null;
const load = () => (coming ||= Promise.all([read('random-animals'), read('more-facts')]).then(([animals, more]) => { list = animals; facts = more; all = new Map(animals.map((animal) => [animal.s, animal])); on = on.map(({ s }) => all.get(s)); }).catch((error) => { coming = null; throw error; }));

let kind = '';
let own = []; // slugs
let had = [];
let turned = 0;
let busy = false, hurry = false;
let ahead = null; // the next spin, drawn early so that its pictures are here before the tap

const KEY = 'abs:wheel';
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ own })); } catch { /* full, or not allowed */ } };
const pool = () => (kind === 'own' ? own.map((slug) => all.get(slug)) : list.filter((animal) => !kind || animal.in.includes(kind)));
const next = () => deal(pool(), $('[data-off]').checked ? had : [], kind === 'own' ? { most: OWN_MOST, keep: true } : {});

const picture = (animal, width) => `/images/animals/v/${animal.s}-${animal.h}-${width}.webp`;
const big = (animal) => {
    const img = new Image();
    img.sizes = '(max-width: 899px) 92vw, 560px';
    img.srcset = animal.w.map((width) => `${picture(animal, width)} ${width}w`).join(', ');
    img.src = picture(animal, animal.w.at(-1));
    img.alt = animal.n;
    img.style.setProperty('--most', `${animal.w.at(-1)}px`);
    return img;
};
function prepare() {
    ahead = next();
    for (const animal of ahead.animals) new Image().src = picture(animal, 256);
    ahead.img = big(ahead.animals[ahead.pick]);
}

/* ---------------------------------------------------------------- the wheel */

function put(item, animal) {
    item.dataset.slug = animal.s;
    const img = item.firstElementChild || item.appendChild(Object.assign(new Image(), { width: 256, height: 192 }));
    img.src = picture(animal, 256);
    img.alt = animal.n;
}
const paint = () => { disc.style.background = colors(on); };
const turn = (to) => { turned = to; disc.style.transform = `rotate(${to}deg)`; };
// Everybody at once: another kind, or a wheel with more or fewer slices.
function lay(animals) {
    on = [...animals];
    disc.style.setProperty('--size', `${sizeOn(on.length)}%`);
    disc.replaceChildren(...on.map((animal, i) => {
        const item = document.createElement('li');
        item.style.setProperty('--turn', `${i * 360 / on.length}deg`);
        put(item, animal);
        return item;
    }));
    paint();
    if (!still.matches) disc.animate([{ scale: .94 }, { scale: 1 }], { duration: 170, easing: 'ease-out' });
}
function say(words) {
    label.textContent = words;
    button.style.setProperty('--letters', Math.max(words.length, 8));
}

const LONG = 4400, BACK = 190;
function run(animals, pick) {
    const count = animals.length;
    const from = turned, to = goal(from, pick, count, Math.random());
    if (still.matches) { lay(animals); turn(to); return Promise.resolve(); }
    const waiting = new Set(animals.keys());
    let past = 0, before = performance.now(), slot = under(from, count), ticked = 0;
    return new Promise((done) => {
        requestAnimationFrame(function frame(time) {
            past += Math.min(250, Math.max(0, time - before)) * (hurry ? 4 : 1); // a slow phone skips pictures, not time
            before = time;
            // It draws back a little first, like the arm that turns it.
            const left = 1 - Math.min(1, Math.max(0, past - BACK) / LONG);
            turn(past < BACK ? from - 8 * Math.sin(past / BACK * Math.PI / 2) : to - (to - from + 8) * left ** 3);
            if (past > BACK && waiting.size) {
                for (const i of waiting) {
                    const at = mod(i * 360 / count + turned, 360);
                    if ((at < 100 || at > 260) && left > .84) continue;
                    on[i] = animals[i];
                    put(disc.children[i], animals[i]);
                    waiting.delete(i);
                }
                paint();
            }
            const now = under(turned, count);
            if (now !== slot) {
                slot = now;
                say(on[slot].n);
                if (time - ticked > 45) {
                    ticked = time;
                    sfx.tick();
                    pointer.animate([{ rotate: '-24deg' }, { rotate: '0deg' }], { duration: 130, easing: 'ease-out' });
                }
            }
            if (left > 0) requestAnimationFrame(frame); else done();
        });
    });
}

let counted = false;
async function spin() {
    if (busy) { hurry = true; return; }
    if (kind === 'own' && own.length < 2) return makeOwn();
    busy = true;
    hurry = false;
    try { await load(); } catch { busy = false; $('[data-oops]').hidden = false; return; }
    $('[data-oops]').hidden = true;
    if (!ahead) prepare();
    const { animals, pick, over, img } = ahead;
    ahead = null;
    if (over) had = [];
    if (!counted) { counted = true; measure('random_animal', { kind: 'wheel', how_many: 1 }); }
    root.dataset.state = 'spin';
    $('[data-next]').hidden = true;
    $('[data-more]').hidden = true;
    disc.querySelector('.is-it')?.classList.remove('is-it');
    button.classList.remove('btn-gold');
    button.classList.add('is-live');
    say(on[under(turned, on.length)].n);
    if (animals.length !== on.length) { lay(animals); await pause(200); }
    await run(animals, pick);
    const animal = animals[pick];
    say(animal.n);
    disc.children[pick].classList.add('is-it');
    await Promise.all([pause(520), Promise.race([img.decode().catch(() => {}), new Promise((done) => setTimeout(done, 1200))])]);
    show(animal, img);
    had = [...had.filter((slug) => slug !== animal.s), animal.s];
    drawHad();
    busy = false;
    prepare();
}

/* ---------------------------------------------------------------- whom it picked */

function show(animal, img) {
    const under = grounds[animal.at === 'water' ? 'water' : 'land'];
    got.dataset.at = animal.at;
    got.dataset.slug = animal.s;
    $('[data-ground-small]').srcset = under.small;
    $('[data-ground-wide]').src = under.wide;
    $('[data-pic]').replaceChildren(img);
    $('[data-name]').textContent = animal.n;
    $('[data-name]').style.setProperty('--letters', animal.n.length);
    const weight = $('[data-weight]');
    weight.innerHTML = weightPair(animal.t);
    if (animal.t.length) weight.append('. ' + animal.t[2] + '.');
    $('[data-fact]').textContent = animal.f;
    for (const each of root.querySelectorAll('[data-facts]')) each.replaceChildren(...(facts[animal.s] || []).map((fact) => Object.assign(document.createElement('li'), { textContent: fact })));
    $('[data-stats]').href = `/stats/${animal.s}`;
    $('[data-stats]').textContent = `All about the ${animal.n}`;
    got.hidden = false;
    $('[data-intro]').hidden = true;
    $('[data-more]').hidden = false;
    root.dataset.state = 'got';
    button.classList.remove('is-live');
    say('Spin again');
    // From here on it's a question somebody can be good at. The daily game asks for an animal that only just wins; some animals aren't in it.
    const question = $('[data-next]');
    question.href = animal.d ? `/extreme-diff#${animal.s}` : `/compare?a=${animal.s}`;
    question.hidden = false;
    $('[data-said]').textContent = `${animal.n}. ${animal.f}`;
    if (!still.matches) got.animate([{ opacity: 0, scale: .92 }, { opacity: 1, scale: 1 }], { duration: 150, easing: 'ease-out' });
    arrive({ box: got, img, words: $('[data-words]'), animal, here: () => root.dataset.state === 'got' });
}
function drawHad() {
    $('[data-had]').hidden = !had.length;
    $('[data-had-list]').innerHTML = had.map((slug) => all.get(slug)).map((animal) => `<li><a href="/stats/${animal.s}"><img src="${picture(animal, 256)}" width="42" height="32" alt="" loading="lazy" />${esc(animal.n)}</a></li>`).join('');
}

/* ---------------------------------------------------------------- which animals */

// The wheel as it is before a spin.
function reset() {
    if (busy) return;
    got.hidden = true;
    $('[data-more]').hidden = true;
    $('[data-next]').hidden = true;
    button.classList.add('btn-gold');
    say('Spin the wheel');
    root.dataset.state = 'ready';
    if (pool().length) { prepare(); lay(ahead.animals); }
}
async function choose(to) {
    if (busy) return;
    if (to === 'own' && own.length < 2) return makeOwn();
    try { await load(); } catch { $('[data-oops]').hidden = false; return; }
    kind = to;
    for (const each of root.querySelectorAll('[data-kind]')) each.setAttribute('aria-pressed', String(each.dataset.kind === kind));
    const hash = kind === 'own' ? linkOf(own) : kind ? `#${kind}` : '';
    if (location.hash !== hash) history.replaceState(history.state, '', `${location.pathname}${hash}`);
    reset();
}
for (const each of root.querySelectorAll('[data-kind]')) each.addEventListener('click', () => { sfx.tab(); choose(each.dataset.kind); });

const find = $('[data-find]');
function makeOwn() {
    $('[data-own]').scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth', block: 'center' });
    find.focus({ preventScroll: true });
}
function drawOwn() {
    $('[data-own-list]').innerHTML = own.map((slug) => all.get(slug)).map((animal) => `<li><button type="button" data-out="${animal.s}" aria-label="Take ${esc(animal.n)} off"><img src="${picture(animal, 256)}" width="42" height="32" alt="" />${esc(animal.n)}</button></li>`).join('');
    $('[data-own-tools]').hidden = own.length < 2;
}
let matches = [];
async function look() {
    const text = find.value.trim();
    try { await load(); } catch { toast('That didn’t load. Try again.'); return; }
    matches = text ? meant(list.map((animal, r) => ({ n: animal.n, s: animal.s, r, animal })).filter(({ s }) => !own.includes(s)), text, searchAnimals).slice(0, 5).map(({ animal }) => animal) : [];
    const box = $('[data-found]');
    box.hidden = !text;
    box.innerHTML = matches.map((animal) => `<button type="button" data-in="${animal.s}"><img src="${picture(animal, 256)}" width="42" height="32" alt="" />${esc(animal.n)}</button>`).join('') || '<p>We don’t have that one.</p>';
}
function add(slug) {
    if (own.length >= OWN_MOST) return toast(`${OWN_MOST} is as many as fit on it.`);
    own = [...own, slug];
    changed();
    find.value = '';
    look();
    find.focus({ preventScroll: true });
}
function changed() {
    keep();
    drawOwn();
    if (own.length > 1) choose('own'); else if (kind === 'own') choose('');
}
find.addEventListener('input', look);
find.addEventListener('keydown', (event) => { if (event.key === 'Enter' && matches[0]) { event.preventDefault(); add(matches[0].s); } });
$('[data-found]').addEventListener('click', (event) => { const slug = event.target.closest('[data-in]')?.dataset.in; if (slug) add(slug); });
$('[data-own-list]').addEventListener('click', (event) => { const slug = event.target.closest('[data-out]')?.dataset.out; if (slug && !busy) { own = own.filter((one) => one !== slug); changed(); } });
$('[data-clear]').addEventListener('click', () => { if (!busy) { own = []; changed(); } });
$('[data-share]').addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}${linkOf(own)}`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ text: 'Spin my animal wheel', url }); measure('share', { method: 'native', content_type: 'animal_wheel' }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); toast('Copied. Paste it anywhere.'); measure('share', { method: 'copy', content_type: 'animal_wheel' }); } catch { toast(url); }
});
$('[data-back]').addEventListener('click', () => { had = []; drawHad(); ahead = null; toast('Everybody is back on the wheel.'); });
$('[data-off]').addEventListener('change', () => { ahead = null; });

/* ---------------------------------------------------------------- hands */

button.addEventListener('click', spin);
// Pushed with a finger, it goes from where the finger left it.
const spot = $('[data-spot]');
const stage = $('[data-stage]');
let hand = null;
const angleOf = ({ clientX, clientY }) => { const box = spot.getBoundingClientRect(); return Math.atan2(clientY - box.top - box.height / 2, clientX - box.left - box.width / 2) * 180 / Math.PI; };
stage.addEventListener('pointerdown', (event) => { if (!busy && event.button === 0) hand = { id: event.pointerId, at: angleOf(event) }; });
stage.addEventListener('pointermove', (event) => {
    if (hand?.id !== event.pointerId || busy) return;
    const at = angleOf(event);
    turn(turned + mod(at - hand.at + 180, 360) - 180);
    hand.at = at;
});
addEventListener('pointercancel', () => { hand = null; });
addEventListener('pointerup', () => { hand = null; });
stage.addEventListener('click', spin);

/* ---------------------------------------------------------------- the start */

try { own = (JSON.parse(localStorage.getItem(KEY))?.own || []).filter((slug) => typeof slug === 'string'); } catch { /* nothing kept, or not allowed to keep anything */ }
function follow() {
    const theirs = readOwn(location.hash);
    if (theirs) own = theirs.filter((slug) => all.has(slug));
    drawOwn();
    if (theirs && own.length > 1) return choose('own');
    const named = location.hash.slice(1);
    if (named && [...root.querySelectorAll('[data-kind]')].some(({ dataset }) => dataset.kind === named)) return choose(named);
    if (!ahead && !busy) prepare();
}
const begin = () => load().then(() => { own = own.filter((slug) => all.has(slug)).slice(0, OWN_MOST); follow(); }).catch(() => {});
addEventListener('hashchange', begin);
answerEarly(root);
if (location.hash.length > 1 || own.length) begin(); else (window.requestIdleCallback || ((act) => setTimeout(act, 600)))(begin);
