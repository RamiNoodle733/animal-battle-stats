import { weightPair } from '../lib/unit-text.mjs';
// The button of /random-animal-generator and /random-animal-facts.
import { arrive } from './animal-arrives.js';
import { sfx } from './sfx.js';
import { measure } from './analytics.js';

const root = document.querySelector('[data-random]');
const kind = root.dataset.random;
const $ = (selector) => root.querySelector(selector);
const stage = $('[data-animals]');
const button = $('[data-new]');
const grounds = JSON.parse(root.dataset.grounds);

const facts = 'facts' in root.dataset;
const read = (name) => fetch(`/data/${name}.json`).then((response) => { if (!response.ok) throw new Error(`${name} ${response.status}`); return response.json(); });
let list = null;
const load = () => (list ||= Promise.all([read('random-animals'), facts ? read('more-facts') : null])
    .then(([all, more]) => {
        // On the facts page every animal has three, and starts with any of them.
        if (more) for (const animal of all) { animal.facts = [animal.f, ...more[animal.s]]; animal.nth = Math.floor(Math.random() * animal.facts.length); }
        return all.filter((animal) => !kind || animal.in.includes(kind));
    })
    .catch((error) => { list = null; throw error; }));
const factOf = (animal) => (animal.facts ? animal.facts[(animal.nth += 1) % animal.facts.length] : animal.f);

let count = 1;
let hide = false;
let turn = 0;
let shown = [stage.firstElementChild.dataset.slug];
let bag = [];
let more = null; // two further facts for every animal, on the pages with three
let alone = null; // the one animal on the stage, when its name is known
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
            if (count === 1) lead([animal], true);
        };
        li.addEventListener('click', reveal, { once: true });
    } else words.append(nameOf(animal));
    if (animal.t.length) {
        const weight = make('span', 'ra-weight');
        weight.innerHTML = weightPair(animal.t);
        weight.append('. ' + animal.t[2] + '.');
        words.append(weight);
    }
    words.append(make('p', 'ra-fact', factOf(animal)));
    li.append(ground, pic, words);
    return li;
}
const say = (words) => { $('[data-said]').textContent = words; };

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
    items.forEach((li, index) => arrive({ box: li, img: li.querySelector('.ra-pic img'), words: li.querySelector('.ra-words'), animal: now[index].animal, index, here: () => mine === turn }));
    say(hide ? (count === 1 ? 'A new animal. Its name is hidden.' : `${count} new animals. Their names are hidden.`) : now.map(({ animal }) => animal.n).join(', '));
    lead(now.map(({ animal }) => animal));
    if (!counted) { counted = true; measure('random_animal', { kind: facts ? 'facts' : kind || 'all', how_many: count }); }
    prepare(all);
}
// Where to from here: two animals can fight. One has its numbers and the daily game's question, or a fight where that game doesn't have it.
function lead(animals, known = !hide) {
    const [one, two] = animals;
    alone = animals.length === 1 && known ? one : null;
    const fight = $('[data-fight]'), barely = $('[data-barely]'), stats = $('[data-stats]');
    barely.hidden = !alone?.d;
    barely.href = `/extreme-diff#${one.s}`;
    fight.hidden = animals.length !== 2 && (!alone || Boolean(alone.d));
    fight.href = `/compare?a=${one.s}${two ? `&b=${two.s}` : ''}`;
    fight.textContent = two ? 'Who would win?' : 'Who beats it in a fight?';
    stats.hidden = !alone;
    stats.href = `/stats/${one.s}`;
    tellMore();
}
function tellMore() {
    const two = $('[data-two]');
    if (!two) return;
    two.hidden = !alone || !more;
    if (!two.hidden) two.replaceChildren(...more[alone.s].map((fact) => make('li', '', fact)));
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
(window.requestIdleCallback || ((act) => setTimeout(act, 600)))(() => {
    load().then((all) => { if (!coming && !turn) prepare(all); }).catch(() => {});
    if (!facts) read('more-facts').then((all) => { more = all; if (alone) tellMore(); }).catch(() => {});
});
