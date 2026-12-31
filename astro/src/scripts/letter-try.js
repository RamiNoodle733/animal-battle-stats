// The box on "Animals that start with N" and "Animals with stripes" (components/LetterTry.astro): type an animal and see its points. Rare
// Spawn's rules and its names only come once somebody goes to the box. Nothing here is paid or kept. On "Tiere mit N"
// (components/LettersAbroad.astro) the rules, the names and the words are those of its language (lib/rare-abroad.mjs).
import { measure } from './analytics.js';
import { OPEN } from '../lib/heard.mjs';

const form = document.querySelector('[data-letter-try]');
const $ = (name) => form.querySelector(`[data-${name}]`);
const { letterTry: page, ask, letter, only, tongue } = form.dataset;
const input = $('word');
const compare = form.dataset.compare && JSON.parse(form.dataset.compare);
if (compare) measure('rare_animals_open');
const GAMES = import.meta.glob('../../../data/rare/abroad/??/game.json');

// What this page asks for, in English. The game has no question about X, "an X in its name" stands in for it.
async function english() {
    const [rules, cards, scale] = await Promise.all([import('../lib/rare.mjs'), import('./rare-card.js'), OPEN && import('../lib/rare-scale.mjs')]);
    const not = { pig: 'No pigs in this one. Try another.', human: 'nice try.', unknown: 'We don’t know that one. Try another.' };
    if (page === 'baby') {
        const [{ asked, babyList, babyAnswer }, { default: data }] = await Promise.all([import('../lib/baby-names.mjs'), import('../../../data/baby-names.json')]);
        const { lookup } = babyList(data);
        return {
            rules: { ...rules, filesFor: (typed) => (lookup(asked(typed)) ? [] : rules.filesFor(asked(typed))) }, cards, names: cards.names, not,
            judge: (typed, book) => babyAnswer(typed, book, lookup)
        };
    }
    const looked = ({ looks }) => `${looks.toLocaleString('en-US')} look-ups on Wikipedia in November`;
    if (compare) {
        const { anyAnimal, comparison } = await import('../lib/rare-answer.mjs');
        return { rules, cards, scale, names: cards.names, not, judge: anyAnimal, looked, comparison };
    }
    const { traitWord } = await import('../lib/trait-word.mjs');
    const rule = only ? { only: await cards.file(`traits/${only}`).then(({ names, also }) => new Set([...names, ...also])) } : rules.ASKS[ask][2];
    return {
        scale, rules: { ...rules, filesFor: (typed) => rules.filesFor(traitWord(only, typed)) }, cards, names: cards.names,
        judge: (typed, book) => rules.judgeBy(rule, traitWord(only, typed), book),
        starts: (name) => rules.flat(name)[0] === letter,
        not, looked
    };
}
async function abroad() {
    const [{ default: own }, { flat, makeTongue }, { kindOf }, cards, { count, say, speak }] = await Promise.all([GAMES[`../../../data/rare/abroad/${tongue}/game.json`](), import('../lib/rare-abroad.mjs'), import('../lib/rare.mjs'), import('./rare-card.js'), import('../lib/tongue.mjs')]);
    speak(tongue, { lines: own.lines });
    const rules = { ...makeTongue(tongue, own, own.count), kindOf };
    return {
        rules, cards, names: cards.namesIn(`${tongue}/names`),
        judge: (typed, book) => rules.judge(ask, typed, book),
        // Ł and Ñ are letters of their own there. É is an E.
        starts: (name) => (letter === ask && !['tr', 'sv'].includes(tongue) ? flat(name)[0] : name[0].toLocaleLowerCase(tongue)) === letter,
        not: { pig: say('No pigs in this one. Try another.'), human: say('nice try.'), unknown: say('We don’t know that one. Try another.') },
        looked: ({ looks }) => (looks === null ? say('Wikipedia has no page about it') : say('{looks} look-ups on Wikipedia in November', { looks: count(looks) }))
    };
}
let game;
const load = () => (game ||= (tongue ? abroad() : english()).catch((error) => { game = null; throw error; }));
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
    try { const { rules, names } = await load(); await Promise.all(rules.filesFor(input.value).map(names)); } catch { /* the answer asks again */ }
});

form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const typed = input.value.trim();
    if (!typed) { input.focus(); return; }
    const mine = ++turn;
    if (page === 'baby' || compare) $('got').hidden = true;
    let now;
    let got;
    try {
        now = await load();
        got = now.judge(typed, now.rules.bookOf(...await Promise.all(now.rules.filesFor(typed).map(now.names))));
    } catch { if (mine === turn) no(form.dataset.offline); return; }
    if (mine !== turn || !form.isConnected) return;
    if (page === 'baby' && got.is === 'yes') {
        measure('letters_try', { letter: page });
        $('says').textContent = got.text;
        if (got.photo) {
            $('photo').src = now.cards.photo(got.photo);
            $('photo').alt = got.name;
            $('got').hidden = false;
        }
        input.select();
        return;
    }
    if (letter && got.is === 'yes' && !now.starts(got.name)) got = { is: 'no' };
    if (got.is !== 'yes') { no(now.not[got.is] || form.dataset.no); return; }
    const { rules, cards } = now;
    const miles = now.scale;
    if (miles) got = { ...got, points: miles.milesOf(got.looks) };
    if (compare) {
        measure('rare_animals_try');
        $('comparison').textContent = now.comparison(got.looks, compare);
    } else measure('letters_try', { letter: page, tongue });
    $('says').textContent = rules.lineFor((miles ? miles.stepOf : rules.kindOf)(got.points).id, got.name, turn);
    $('looks').textContent = `${now.looked(got)}${got.as ? ` (${got.as})` : ''}`;
    $('name').textContent = got.name;
    if (got.photo) $('photo').src = cards.photo(got.photo); else $('photo').removeAttribute('src');
    $('got').hidden = false;
    input.select();
    cards.climb({ card: $('card'), number: $('points'), kind: $('kind'), steps: miles?.STEPS, unit: miles ? ' miles' : '', nameOf: rules.kindName }, got.points, () => mine === turn);
});

// From here into the game, with the box or without it
document.addEventListener('click', (event) => {
    if (!event.target.closest?.('[data-letter-play]')) return;
    if (compare) measure('rare_animals_play');
    else measure('letters_play', { letter: page, tongue });
});
