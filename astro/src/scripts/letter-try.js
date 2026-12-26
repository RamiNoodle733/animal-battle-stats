// The box on "Animals that start with N" (components/LetterTry.astro): type an animal and see its points. Rare Spawn's rules and its names only
// come once somebody goes to the box. Nothing here is paid or kept.
import { measure } from './analytics.js';

const form = document.querySelector('[data-letter-try]');
const $ = (name) => form.querySelector(`[data-${name}]`);
const letter = form.dataset.letterTry;
const input = $('word');
const NOT = { pig: 'No pigs in this one. Try another.', human: 'nice try.', unknown: 'We don’t know that one. Try another.' };
let parts;
const load = () => (parts ||= Promise.all([import('../lib/rare.mjs'), import('./rare-card.js')]).catch((error) => { parts = null; throw error; }));
let turn = 0;

function no(words) {
    $('says').textContent = words;
    $('box').classList.remove('no');
    void form.offsetWidth;
    $('box').classList.add('no');
    input.select();
}

input.addEventListener('focus', () => { load().catch(() => {}); }, { once: true });
input.addEventListener('input', async () => {
    try { const [{ filesFor }, { names }] = await load(); await Promise.all(filesFor(input.value).map(names)); } catch { /* the answer asks again */ }
});

form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const typed = input.value.trim();
    if (!typed) { input.focus(); return; }
    const mine = ++turn;
    let rules;
    let cards;
    let got;
    try {
        [rules, cards] = await load();
        // The game has no question about X, "an X in its name" stands in for it.
        got = rules.judge(letter === 'x' ? 'hasx' : letter, typed, rules.bookOf(...await Promise.all(rules.filesFor(typed).map(cards.names))));
    } catch { if (mine === turn) no('No connection. Tap Go again.'); return; }
    if (mine !== turn) return;
    if (got.is === 'yes' && rules.flat(got.name)[0] !== letter) got = { is: 'no' };
    if (got.is !== 'yes') { no(NOT[got.is] || `That doesn’t start with ${letter.toUpperCase()}.`); return; }
    measure('letters_try', { letter });
    $('says').textContent = rules.lineFor(rules.kindOf(got.points).id, got.name, turn);
    $('looks').textContent = `${got.looks.toLocaleString('en-US')} look-ups on Wikipedia in November${got.as ? ` (${got.as})` : ''}`;
    $('name').textContent = got.name;
    if (got.photo) $('photo').src = cards.photo(got.photo); else $('photo').removeAttribute('src');
    $('got').hidden = false;
    input.select();
    cards.climb({ card: $('card'), number: $('points'), kind: $('kind') }, got.points, () => mine === turn);
});

// From here into the game, with the box or without it
document.addEventListener('click', (event) => { if (event.target.closest?.('[data-letter-play]')) measure('letters_play', { letter }); });
