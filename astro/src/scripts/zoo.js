import zoos from '../../../data/zoos.json';
import names from '../../../data/zoo-names.json';
import facts from '../../../data/zoo-facts.json';
import photos from '../../../data/zoom.json';
import { hide } from '../lib/again.mjs';
import { LOOKS } from '../lib/zoom.mjs';
import { animalOn, shareText, zooDay, zooSearch } from '../lib/zoo.mjs';
import { escapeHtml as esc } from '../lib/animal-search.mjs';
import { animalPicker } from './animal-picker.js';
import { zooCounter } from './zoo-counter.js';

const root = document.querySelector('[data-zoo]');
const $ = (key) => root.querySelector(`[data-${key}]`);
const { slug, name, order } = zoos.find((row) => row.slug === root.dataset.zoo);
const key = 'abs-zoo-' + slug;
const today = () => zooDay(new Date());
const count = zooCounter(slug, today);
const still = matchMedia('(prefers-reduced-motion: reduce)');
let roster, credits, photo, answer, day, midnight;
let tries = [];
let request = 0;
const won = () => tries.at(-1) === answer;
const done = () => won() || tries.length === LOOKS;
const animal = (id) => roster.find((row) => row.s === id);
const picker = animalPicker(root, {
    blocked: (id) => tries.includes(id) ? 'Already guessed' : '',
    look: () => {},
    pick(id) {
        if (refresh() || done()) return;
        tries.push(id);
        try { localStorage.setItem(key, JSON.stringify({ day, answer, tries })); } catch { /* keep playing here */ }
        count('guess');
        if (done()) count('done');
        show(true);
    },
    hint: () => tries.length ? '' : 'Each wrong guess zooms out a little.'
}, {
    label: (row, why) => esc(row.n) + (why ? ` <small>${why}</small>` : ''),
    notHere: async () => 'No animal by that name. Try another.',
    error: () => { $('hint').textContent = 'Choose an animal from the list.'; },
    shake: false
});

function reveal(focus) {
    const title = animal(answer).n.toLowerCase().replace(/^pallas/, 'Pallas').replace(/^gila/, 'Gila')
        .replace(/^gal[aá]pagos/, 'Galápagos').replace(/^african/, 'African').replace(/^eurasian/, 'Eurasian')
        .replace(/^tasmanian/, 'Tasmanian').replace(/^komodo/, 'Komodo').replace(/^arctic/, 'Arctic');
    $('answer').textContent = `It's ${/^[aeiou]/i.test(title) ? 'an' : 'a'} ${title}!`;
    const at = tries.length;
    $('score').textContent = won() ? `You got it on the ${at}${['', 'st', 'nd', 'rd'][at] || 'th'} look` : 'Now you know';
    $('fact').textContent = facts[answer]?.fact || '';
    const [by, license, terms, source] = credits[photo.id];
    const link = (words, url) => url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(words)}</a>` : esc(words);
    $('credit').innerHTML = `Photo: ${link(by, source)}, ${link(license, terms)}, cropped`;
    $('found').hidden = false;
    if (focus) $('answer').focus({ preventScroll: true });
}

// Decode before swapping. A failed step can be retried without spending another guess.
async function show(focus = false) {
    const ticket = ++request;
    picker.close();
    $('pick').hidden = true;
    $('retry').hidden = true;
    $('loading').textContent = '';
    const wait = setTimeout(() => {
        if (ticket !== request) return;
        $('loading').textContent = 'Loading the photo…';
        $('retry').hidden = false;
    }, 4000);
    try {
        const look = done() ? LOOKS : tries.length + 1;
        const image = new Image(800, 600);
        image.alt = 'A close-up of an animal';
        image.src = `/images/zoom/${photo.id}/${look}.webp`;
        const read = async (path) => (await fetch(path)).json();
        const [, list, by] = await Promise.all([image.decode(), roster || read('/data/animals-lite.json'), credits || read('/data/zoom-credits.json')]);
        if (ticket !== request || refresh()) return;
        if (!roster) {
            roster = list.filter(({ s }) => !/(^|-)(boar|warthog|hog|pig)$/.test(s));
            picker.load(roster, zooSearch(roster, names[slug]));
        }
        credits = by;
        if (!animal(answer) || !credits[photo.id]) throw new Error('Missing photo information');
        if (tries.some((id) => !animal(id))) { tries = []; show(); return; }
        $('retry').hidden = true;
        $('loading').textContent = '';
        $('look').hidden = done();
        $('look').textContent = `Look ${look} of ${LOOKS}`;
        $('tries').innerHTML = tries.filter((id) => id !== answer).map((id) => `<li>${esc(animal(id).n)}</li>`).join('');
        if (done()) image.alt = animal(answer).n;
        $('view').replaceChildren(image);
        if (focus && !still.matches && image.animate) {
            image.style.transformOrigin = `${photo.x * 100}% ${photo.y * 100}%`;
            image.animate([{ transform: `scale(${photo.r ** (look - tries.length)})` }, { transform: 'none' }], { duration: 480, easing: 'ease-out' });
        }
        if (done()) reveal(focus);
        else {
            $('pick').hidden = false;
            picker.open('Type any animal', { focus: focus && !picker.touch() });
        }
    } catch {
        if (ticket !== request) return;
        $('view').replaceChildren();
        $('loading').textContent = "The photo didn't load.";
        $('retry').hidden = false;
    } finally { clearTimeout(wait); }
}
$('retry').addEventListener('click', () => show(true));

function refresh() {
    const now = new Date();
    if (day === zooDay(now)) return false;
    day = zooDay(now);
    answer = animalOn(order, day);
    photo = photos.find(({ id }) => id === hide(answer));
    tries = [];
    try {
        const saved = JSON.parse(localStorage.getItem(key));
        if (saved?.day === day && saved.answer === answer && Array.isArray(saved.tries) && saved.tries.length <= LOOKS) tries = saved.tries;
    } catch { /* missing or blocked storage */ }
    $('date').textContent = now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    $('view').replaceChildren();
    $('found').hidden = true;
    $('said').textContent = '';
    $('tries').replaceChildren();
    $('look').hidden = false;
    $('look').textContent = `Look 1 of ${LOOKS}`;
    clearTimeout(midnight);
    midnight = setTimeout(refresh, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now + 10);
    show();
    return true;
}
window.addEventListener('pageshow', refresh);
document.addEventListener('visibilitychange', refresh);
window.addEventListener('focus', refresh);
$('on').addEventListener('click', () => count('on'));
$('send').addEventListener('click', async () => {
    if (refresh()) return;
    const sentDay = day;
    const text = shareText(name, won(), tries.length);
    const url = location.origin + '/zoo/' + slug;
    if (navigator.share && picker.touch()) {
        try { await navigator.share({ text, url }); count('send', sentDay); return; }
        catch (error) { if (error?.name === 'AbortError') return; }
    }
    try {
        await navigator.clipboard.writeText(text + '\n' + url);
        count('send', sentDay);
        if (day === sentDay) $('said').textContent = 'Copied. Paste it in a message.';
    } catch { if (day === sentDay) $('said').textContent = text + ' ' + url; }
});

function fit() {
    root.style.setProperty('--visible', (window.visualViewport?.height || window.innerHeight) + 'px');
}
window.visualViewport?.addEventListener('resize', fit);
$('input').addEventListener('focus', fit);
refresh();
