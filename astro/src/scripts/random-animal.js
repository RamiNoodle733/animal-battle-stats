// The button of /random-animal-generator and /random-animal-facts. An animal arrives the way it moves: birds glide in, sea animals swim in, both head
// first, and the rest drop onto the sand as heavily as they are, so an elephant shakes the place and a ladybug doesn't.
// Its name comes when it lands.
import { sfx, shake } from './sfx.js';
import { measure } from './analytics.js';

const root = document.querySelector('[data-random]');
const kind = root.dataset.random;
const $ = (selector) => root.querySelector(selector);
const stage = $('[data-animals]');
const button = $('[data-new]');
const grounds = JSON.parse(root.dataset.grounds);
const still = matchMedia('(prefers-reduced-motion: reduce)');

let list = null;
const load = () => (list ||= fetch('/data/random-animals.json')
    .then((response) => { if (!response.ok) throw new Error(`random-animals ${response.status}`); return response.json(); })
    .then((all) => all.filter((animal) => !kind || animal.in.includes(kind)))
    .catch((error) => { list = null; throw error; }));

let count = 1;
let hide = false;
let turn = 0;
let shown = [stage.firstElementChild.dataset.slug];
let bag = [];
let coming = null; // the next ones, already drawn, so that their pictures are here before the tap

// Nobody comes back before everybody else has been here.
function draw(all, how) {
    const out = [];
    while (out.length < how) {
        if (!bag.length) {
            bag = all.filter((animal) => !out.includes(animal) && !shown.includes(animal.s));
            for (let i = bag.length - 1; i > 0; i -= 1) {
                const j = Math.floor(Math.random() * (i + 1));
                [bag[i], bag[j]] = [bag[j], bag[i]];
            }
        }
        out.push(bag.pop());
    }
    return out;
}

const picture = (animal, width) => `/images/animals/v/${animal.s}-${animal.h}-${width}.webp`;
function image(animal) {
    const img = new Image();
    img.sizes = count === 1 ? '(max-width: 760px) 92vw, 620px' : '(max-width: 760px) 46vw, 340px';
    img.srcset = animal.w.map((width) => `${picture(animal, width)} ${width}w`).join(', ');
    img.src = picture(animal, animal.w.at(-1));
    img.style.setProperty('--most', `${animal.w.at(-1)}px`);
    return img;
}
function prepare(all) {
    coming = { count, animals: draw(all, count).map((animal) => ({ animal, img: image(animal) })) };
}

const make = (tag, name, text) => { const node = document.createElement(tag); node.className = name; if (text) node.textContent = text; return node; };
function nameOf(animal) {
    const name = make('b', 'ra-name', animal.n);
    name.style.setProperty('--letters', animal.n.length);
    return name;
}
function item({ animal, img }) {
    const li = make('li', 'ra-animal');
    li.dataset.slug = animal.s;
    li.dataset.at = animal.at;
    const under = grounds[animal.at === 'water' ? 'water' : 'land'];
    const ground = make('picture', 'ra-ground');
    const small = document.createElement('source');
    small.media = count === 1 ? '(max-width: 760px)' : 'all';
    small.srcset = under.small;
    const wide = new Image();
    wide.src = under.wide;
    wide.alt = '';
    ground.append(small, wide);
    const pic = make('span', 'ra-pic');
    img.alt = hide ? 'An animal, its name is hidden' : animal.n;
    pic.append(img);
    const words = make('div', 'ra-words');
    if (hide) {
        const show = make('button', 'ra-show', count > 2 ? 'Show' : 'Show the name');
        show.type = 'button';
        show.setAttribute('aria-label', 'Show the name');
        words.append(show);
        const reveal = () => {
            if (!show.isConnected) return;
            show.replaceWith(nameOf(animal));
            img.alt = animal.n;
            say(animal.n);
            sfx.select();
        };
        li.addEventListener('click', reveal, { once: true });
    } else words.append(nameOf(animal));
    if (animal.t.length) words.append(make('span', 'ra-weight', `${animal.t[0]} (${animal.t[1]}). ${animal.t[2]}.`));
    words.append(make('p', 'ra-fact', animal.f));
    li.append(ground, pic, words);
    return li;
}
const say = (words) => { $('[data-said]').textContent = words; };

// 0 for ten grams and less, 1 for ten tonnes.
const heft = (kg) => Math.min(1, Math.max(0, (Math.log10(kg || 0.001) + 2) / 6));
function thud(weight, li) {
    if (weight > 0.78) sfx.impact(); else if (weight > 0.6) sfx.hit(); else if (weight > 0.45) sfx.select(); else if (weight > 0.15) sfx.tab(); else sfx.tick();
    if (weight > 0.6) shake(li, weight * weight * 1.3);
}
function arrive(li, animal, index, mine) {
    const img = li.querySelector('.ra-pic img');
    const weight = heft(animal.kg);
    const delay = index * 80;
    const tell = (after) => {
        if (!still.matches) li.querySelector('.ra-words').animate([{ transform: 'translateY(10px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 170, delay: delay + after, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'backwards' });
    };
    if (animal.at !== 'land') {
        const side = animal.l ? 1 : -1;
        const from = animal.at === 'water' ? `translate(${48 * side}%, 6%) rotate(${-4 * side}deg)` : `translate(${44 * side}%, -62%) rotate(${-8 * side}deg) scale(.72)`;
        tell(170);
        if (!still.matches) img.animate([{ transform: from, opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 520 + 260 * weight, delay, easing: 'cubic-bezier(.16, .84, .3, 1)', fill: 'backwards' });
        if (!index) { if (animal.at === 'water') sfx.whoosh(); else sfx.back(); }
        return;
    }
    const fall = still.matches ? 0 : 210 + 80 * weight;
    tell(fall);
    if (!still.matches) {
        img.animate([{ transform: 'translateY(-125%)' }, { transform: 'none' }], { duration: fall, delay, easing: 'cubic-bezier(.45, 0, .9, .55)', fill: 'backwards' });
        img.animate([{ transform: 'none' }, { transform: `scale(${1.015 + 0.05 * weight}, ${0.98 - 0.09 * weight})`, easing: 'ease-out' }, { transform: 'none' }], { duration: 170 + 140 * weight, delay: delay + fall });
    }
    setTimeout(() => { if (mine === turn) thud(weight, li); }, delay + fall);
}

let counted = false;
async function next() {
    const mine = turn += 1;
    let all;
    try {
        all = await load();
        if (mine !== turn) return;
        if (coming?.count !== count) prepare(all);
        // Its picture is almost always here already. Nobody waits longer than a second for one that isn't.
        await Promise.race([Promise.all(coming.animals.map(({ img }) => img.decode().catch(() => {}))), new Promise((done) => setTimeout(done, 1000))]);
    } catch {
        if (mine === turn) $('[data-oops]').hidden = false;
        return;
    }
    if (mine !== turn) return;
    $('[data-oops]').hidden = true;
    const now = coming.animals;
    coming = null;
    shown = now.map(({ animal }) => animal.s);
    const items = now.map(item);
    stage.dataset.count = count;
    stage.replaceChildren(...items);
    // Two of them look at each other where they stand side by side.
    if (count === 2) items.forEach((li, index) => li.classList.toggle('ra-turned', Boolean(now[index].animal.l) === !index));
    items.forEach((li, index) => arrive(li, now[index].animal, index, mine));
    say(hide ? (count === 1 ? 'A new animal. Its name is hidden.' : `${count} new animals. Their names are hidden.`) : now.map(({ animal }) => animal.n).join(', '));
    lead(now.map(({ animal }) => animal));
    if (!counted) { counted = true; measure('random_animal', { kind: 'facts' in root.dataset ? 'facts' : kind || 'all', how_many: count }); }
    prepare(all);
}
// Where to from here: two animals can fight, one has its numbers and the daily game's question.
function lead(animals) {
    const [one, two] = animals;
    const fight = $('[data-fight]'), barely = $('[data-barely]'), stats = $('[data-stats]');
    fight.hidden = animals.length !== 2;
    if (!fight.hidden) fight.href = `/compare?a=${one.s}&b=${two.s}`;
    barely.hidden = animals.length !== 1 || !one.d || hide;
    barely.href = `/extreme-diff#${one.s}`;
    stats.hidden = animals.length !== 1 || hide;
    stats.href = `/stats/${one.s}`;
}

button.addEventListener('click', next);
$('[data-fight]').addEventListener('click', () => measure('random_fight'));
for (const choice of root.querySelectorAll('[data-count-btn]')) {
    choice.addEventListener('click', () => {
        count = Number(choice.dataset.countBtn);
        for (const other of root.querySelectorAll('[data-count-btn]')) other.setAttribute('aria-pressed', String(other === choice));
        button.textContent = count === 1 ? 'New animal' : 'New animals';
        next();
    });
}
$('[data-hide]').addEventListener('change', (event) => { hide = event.target.checked; next(); });

// On a phone the row of kinds is wider than the screen: the chosen one is moved into view.
const row = $('.ra-kinds'), chosen = $('.ra-kinds [aria-current]');
row.scrollLeft = chosen.offsetLeft - row.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2;

// The list and the first pictures come once the page has settled, long before most people press.
(window.requestIdleCallback || ((act) => setTimeout(act, 600)))(() => load().then((all) => { if (!coming && !turn) prepare(all); }).catch(() => {}));
