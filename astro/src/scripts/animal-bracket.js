// The animal bracket (/animal-bracket, components/AnimalBracket.astro): you say who's stronger in all 15 fights, then they happen, round
// by round. The rules are in lib/bracket.mjs, every bracket is in data/animal-brackets.json, and the arena is the one of You vs. your chat.
//
// The animal on place p fights next in fight p >> 1, on side p & 1. Place 16 + n is the winner of fight n, so 30 is the champion.
import { shareGame } from './share-game.js';
import { gameLink } from './game-link.js';
import engineModule from '../../../js/battle-engine.js';
import data from '../../../data/animal-brackets.json';
import { FIGHTS, MOST, ROUNDS, decode, encode, factsOf, pairOf, pick, play, readLink, roomFor, roundOf, score, whyOf, winnersOf } from '../lib/bracket.mjs';
import { makeArena } from './extreme-diff-arena.js';
import { still } from './extreme-diff-show.js';
import { makeBracketPay } from './bracket-pay.js';
import { preparePrizes } from './load-effects.js';
import { toModel } from './fighter.js';
import { loadAnimalIndex } from './site.js';
import { answerEarly } from './early-tap.js';
import { measure } from './analytics.js';
import { sfx } from './sfx.js';

const engine = engineModule || globalThis.ABSBattleEngine;
const root = document.querySelector('[data-bracket]');
const nfl = root.dataset.nfl && JSON.parse(root.dataset.nfl);
const $ = (selector) => root.querySelector(selector);
const paper = document.querySelector('[data-paper]');
const slots = new Map([...root.querySelectorAll('[data-place]')].map((node) => [Number(node.dataset.place), node]));
const arena = makeArena(root);
const { show } = arena;
const SIDES = ['you', 'them'];

let animals = new Map();
let models = new Map();
if (nfl) animals = new Map(nfl.cards.map(card => [card.key, card]));
const loaded = nfl ? Promise.resolve() : loadAnimalIndex().then((list) => {
    animals = new Map(list.map((animal) => [animal.s, animal]));
    models = new Map(list.map((animal) => [animal.s, toModel(animal)]));
});
let id = 0; // the bracket on screen, counted from 1
let bracket = null; // { animals: [slug], arena, name }
let fights = []; // how it really goes
let game = null; // { picks: [0 | 1 | null], shown: how many fights have been seen, watch: nobody guessed, saved }
let friend = null; // a friend's 15 answers, from the link
let at = 0; // the fight in the arena
let turn = 0; // goes up with every change of bracket, so a fight that is still running knows it is over
let locked = false; // the moment after an answer
let next = 0; // the timer that ends it

/* ---------------------------------------------------------------- what this device knows */

const KEY = 'abs-bracket-';
const fresh = () => ({ picks: Array(FIGHTS).fill(null), shown: 0, watch: false, saved: false });
function read(number) {
    try {
        const { picks, shown, watch, saved } = JSON.parse(localStorage.getItem(KEY + number));
        if (!/^[01-]{15}$/.test(picks) || !(shown >= 0 && shown <= FIGHTS)) return fresh();
        return { picks: [...picks].map((side) => (side === '-' ? null : Number(side))), shown, watch: Boolean(watch), saved: Boolean(saved) };
    } catch { return fresh(); }
}
function write(number, one) {
    try { localStorage.setItem(KEY + number, JSON.stringify({ ...one, picks: one.picks.map((side) => side ?? '-').join('') })); } catch { /* it still plays, it just isn't kept */ }
}
const keep = () => write(id, game);
const seen = ({ shown }) => shown === FIGHTS;
const filled = ({ picks }) => picks.every((side) => side !== null);
const numbers = nfl ? ['nfl'] : data.brackets.map((_, index) => index + 1);
// One that was begun, or the first that isn't done yet. After the last one it starts over with the first.
const begun = (one) => !seen(one) && (one.watch || one.picks.some((side) => side !== null));
const nextOf = (from) => [...numbers.slice(from), ...numbers.slice(0, from)].find((number) => !seen(read(number))) || (from % numbers.length) + 1;
const resume = () => numbers.find((number) => begun(read(number))) || nextOf(0);

function playOf(number) {
    if (nfl) return nfl;
    const { theme, animals: list } = data.brackets[number - 1];
    const { arena: place, name } = data.themes[theme];
    return { animals: list, arena: place, name, fights: play(engine, models, list, place) };
}
// Finished with answers of one's own, and not on an account yet.
const pending = () => numbers.map((number) => [number, read(number)]).filter(([, one]) => seen(one) && !one.watch && !one.saved && filled(one)).map(([number, one]) => ({ id: number, picks: encode(one.picks) }));

/* ---------------------------------------------------------------- the bracket */

const real = () => fights.map(({ winner }, index) => (index < game.shown ? winner : undefined));
const mine = () => (game.watch ? [] : winnersOf(bracket.animals, game.picks));
const phase = (name) => { root.dataset.phase = name; };
const during = (...names) => names.includes(root.dataset.phase);

function draw() {
    const truth = real();
    const guess = mine();
    const winners = truth.map((winner, index) => winner ?? guess[index]);
    const lost = new Set(fights.slice(0, game.shown).map(({ pair, winner }) => pair.find((one) => one !== winner)));
    for (const [place, node] of slots) {
        const index = place - 16;
        const slug = index < 0 ? bracket.animals[place] : winners[index];
        const animal = animals.get(slug);
        const img = node.querySelector('img');
        const name = node.querySelector('b');
        const up = place < 30 ? winners[place >> 1] : slug;
        const judged = index >= 0 && truth[index] && !game.watch;
        const right = judged && truth[index] === guess[index];
        img.hidden = !animal;
        if (animal && img.getAttribute('src') !== animal.i) img.src = animal.i;
        name.textContent = animal ? animal.n : place === 30 ? 'Champion' : '';
        name.style.setProperty('--n', roomFor(name.textContent));
        // Beaten already, or you said it won't get any further.
        node.classList.toggle('off', Boolean(animal) && ((index >= 0 && !truth[index] && lost.has(slug)) || (Boolean(up) && up !== slug)));
        node.classList.toggle('now', place >> 1 === at && place < 30 && during('pick', 'fight'));
        node.classList.toggle('yes', Boolean(judged && right));
        node.classList.toggle('no', Boolean(judged && !right));
        node.disabled = !animal;
        const guessed = judged && !right ? animals.get(guess[index]) : null;
        node.setAttribute('aria-label', !animal ? (place === 30 ? 'Champion, still open' : 'Still open') : `${animal.n}${judged ? (right ? ', you were right' : `, you said ${guessed?.n || 'nobody'}`) : ''}`);
        node.title = animal ? node.getAttribute('aria-label') : '';
    }
}
function pop(place) {
    if (still) return;
    slots.get(place).animate([{ transform: 'scale(.55)' }, { transform: 'scale(1.16)', offset: 0.6 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
}

/* ---------------------------------------------------------------- words */

const wins = name => nfl ? `The ${name} win` : `${name} wins`;

function say(where, line, small = '') {
    $('[data-where]').textContent = where;
    $('[data-line]').textContent = line;
    $('[data-small]').textContent = small;
    $('[data-small]').hidden = !small;
    $('[data-said]').textContent = '';
}
// Which buttons there are: `two` animals to pick from, one big one to `go` on, or the `end`.
function buttons({ two = false, go = '', end = false }) {
    $('[data-two]').hidden = !two;
    $('[data-press]').hidden = !go;
    $('[data-go]').textContent = go;
    $('[data-end]').hidden = !end;
    if (!end) pay.hide();
    $('[data-watch]').hidden = game.watch || game.shown > 0 || game.picks.some((side) => side !== null);
    $('[data-again]').hidden = !(game.shown || game.picks.some((side) => side !== null)) || during('fight');
    if (nfl) return;
    $('[data-print="results"]').hidden = !end;
    $('[data-print="blank"]').hidden = end;
}
const nth = (index) => {
    if (nfl && index >= 12) return ['AFC final', 'NFC final', 'Super Bowl'][index - 12];
    const { name, from, to } = ROUNDS[roundOf(index)];
    return to - from === 1 ? name : name === 'Round 1' ? `Round 1, fight ${index - from + 1} of ${to - from}` : `${name.slice(0, -1)} ${index - from + 1} of ${to - from}`;
};

/* ---------------------------------------------------------------- filling it in */

const lineOf = ({ weight, size, speed }) => [weight, size, speed].filter(Boolean).map((fact) => fact.replaceAll(' ', '\u00a0')).join(', ');
const pairAt = (index, winners) => pairOf(bracket.animals, winners, index).map((slug) => animals.get(slug));

function ask() {
    at = game.picks.indexOf(null);
    if (at < 0) return ready();
    phase('pick');
    const pair = pairAt(at, mine());
    arena.faceOff(...pair);
    say(nth(at), 'Who’s stronger?', friend && at === 0 ? 'A friend filled this one in too. Do yours, then see who knew more.' : '');
    const facts = nfl ? pair.map(card => `${card.label}, ${card.size}`) : factsOf(pair);
    for (const button of root.querySelectorAll('[data-side-pick]')) {
        const side = button.dataset.sidePick;
        button.querySelector('b').textContent = pair[side].n;
        button.querySelector('small').textContent = nfl ? facts[side] : lineOf(facts[side]);
    }
    buttons({ two: true });
    draw();
}
function ready() {
    phase('ready');
    at = FIGHTS;
    const champion = animals.get(mine()[14]);
    arena.faceOff(...pairAt(14, mine()));
    show.won(SIDES[game.picks[14]]);
    say('All filled in', `Your champion: ${champion.n}`, 'Tap an animal to change your answer.');
    buttons({ go: 'Start the fights' });
    draw();
}
function choose(index, side) {
    if (locked || !during('pick', 'ready')) return;
    if (!game.picks.some((one) => one !== null)) measure('bracket_start', { bracket: id });
    game.picks = pick(bracket.animals, game.picks, index, side);
    keep();
    sfx.tab();
    // The one that goes on steps forward, the other one steps back.
    if (index === at) {
        show.won(SIDES[side]);
        show.sides[SIDES[1 - side]].classList.add('down');
    }
    draw();
    pop(16 + index);
    locked = true;
    next = setTimeout(goOn, still ? 0 : 320);
}
// On to the next question. Whoever is quicker than the pause doesn't have to wait for it.
function goOn() {
    clearTimeout(next);
    if (!locked) return;
    locked = false;
    ask();
}

/* ---------------------------------------------------------------- the fights */

const why = (index) => fights[index].why || whyOf(engine, models, fights[index], bracket.arena);
const sums = (from, to) => { const { right } = score(mine(), fights); return right.slice(from, to).filter(Boolean).length; };

// A team that can't play on land goes out without a blow or an invented health score.
async function showFight(index, options) {
    const { sentence, pair, winner, hp, end } = fights[index];
    if (!sentence) return arena.brawl({ hp, end }, `bracket:${id}:${index}`, options);
    show.won(SIDES[pair.indexOf(winner)]);
    $('[data-small]').textContent = sentence;
    $('[data-small]').hidden = false;
}

async function round() {
    const now = turn;
    const { to } = ROUNDS[roundOf(game.shown)];
    phase('fight');
    buttons({});
    toTop();
    for (let index = game.shown; index < to; index += 1) {
        at = index;
        if (!game.watch && index === FIGHTS - 1) preparePrizes();
        const { pair, winner, hp, sentence } = fights[index];
        root.toggleAttribute('data-walkover', Boolean(sentence));
        const names = pair.map((slug) => animals.get(slug));
        arena.calm();
        arena.faceOff(...names);
        say(nth(index), `${names[0].n} vs. ${names[1].n}`, game.watch ? '' : `You said ${animals.get(mine()[index])?.n}.`);
        draw();
        await arena.wait(650);
        if (now !== turn) return;
        // The final is shown in full, the others start when it's nearly over.
        await showFight(index, index === 14 ? {} : { quick: 2, hush: false });
        if (now !== turn) return;
        const side = pair.indexOf(winner);
        fallen = sentence ? null : { side: SIDES[1 - side], how: hp <= 70 ? 'fall' : side ? 'flat' : 'launch' };
        game.shown = index + 1;
        keep();
        const right = !game.watch && mine()[index] === winner;
        if (!game.watch) show.stamp(right ? 'Right' : 'Wrong', right ? 'won' : 'loss');
        if (right) sfx.impact();
        $('[data-line]').textContent = wins(animals.get(winner).n);
        $('[data-small]').textContent = why(index);
        $('[data-small]').hidden = false;
        draw();
        pop(16 + index);
        await arena.wait(1500);
        if (now !== turn) return;
    }
    if (seen(game)) finish(true); else rest();
}
// Between two rounds: here a class can stop and continue tomorrow.
function rest() {
    phase('rest');
    at = FIGHTS;
    $('[data-stamp]').hidden = true;
    const last = ROUNDS[roundOf(game.shown) - 1];
    const next = ROUNDS[roundOf(game.shown)];
    say(nfl && next.name === 'Final' ? 'Conference finals done' : `${last.name} done`, game.watch ? `${next.to - next.from === 1 ? 'Two are' : `${(next.to - next.from) * 2} are`} left` : `${sums(last.from, last.to)} of ${last.to - last.from} right`, 'You can also stop here and continue another day.');
    const label = nfl && next.name === 'Final' ? 'Super Bowl' : nfl && next.name === 'Semifinals' ? 'conference finals' : next.name.toLowerCase();
    buttons({ go: `Play the ${label}` });
    draw();
}
// Whoever lost lies where it fell, also when the arena makes room for the reward or a phone is turned.
let fallen = null;
function lay() {
    if (!fallen || fallen.how === 'launch' || !during('rest', 'over')) return;
    show.finish(fallen.side, fallen.how);
    for (const one of show.sides[fallen.side].querySelector('.xd-body').getAnimations()) one.finish();
}
new ResizeObserver(lay).observe($('[data-pit]'));
// The two of a fight as they were at its end.
function stand(index) {
    root.removeAttribute('data-walkover');
    const { pair, winner, hp } = fights[index];
    const side = pair.indexOf(winner);
    arena.faceOff(...pair.map((slug) => animals.get(slug)));
    show.health(SIDES[side], hp);
    show.health(SIDES[1 - side], 0);
    show.won(SIDES[side]);
    fallen = { side: SIDES[1 - side], how: 'fall' };
    lay();
}
function finish(first) {
    phase('over');
    at = FIGHTS;
    stand(14);
    const champion = animals.get(fights[14].winner);
    const { count, points } = score(mine(), fights);
    const theirs = friend && !game.watch ? score(winnersOf(bracket.animals, friend), fights) : null;
    const who = theirs && (points === theirs.points ? 'That’s a tie.' : points > theirs.points ? 'You knew more.' : 'Your friend knew more.');
    say(game.watch ? 'The champion' : `${count} of ${FIGHTS} right, ${points} of ${MOST} points`, nfl ? `${wins(champion.n)} the animal Super Bowl` : `${champion.n} wins the bracket`, theirs ? `Your friend got ${theirs.count} right and ${theirs.points} points. ${who}` : why(14));
    buttons({ end: true });
    draw();
    if (game.watch) pay.hide(); else pay.show(first);
    gameLink($('[data-end] .ab-press'),
        game.watch ? null : { game: 'bracket', id, picks: encode(game.picks) },
        { right: count, champion: mine()[14] === fights[14].winner }, first);
    mark();
    if (!first) return;
    if (game.watch || mine()[14] === fights[14].winner) { sfx.win(); show.confetti(70); } else sfx.lose();
    if (!game.watch) measure('bracket_finish', { bracket: id, right: count, points });
    $('[data-line]').focus({ preventScroll: true });
}
// One fight again, for whoever wants to see how that could happen.
async function replay(index) {
    const now = (turn += 1);
    const back = root.dataset.phase;
    phase('fight');
    arena.calm();
    arena.faceOff(...pairAt(index, real()));
    const { hp, sentence, winner } = fights[index];
    root.toggleAttribute('data-walkover', Boolean(sentence));
    toTop();
    await arena.wait(500);
    if (now !== turn) return;
    await showFight(index, { quick: 2 });
    if (now !== turn) return;
    phase(back);
    $('[data-said]').textContent = sentence ? `${animals.get(winner).n} won. ${sentence}` : `${animals.get(winner).n} won with ${hp} of 100 health left. ${why(index)}`;
}

/* ---------------------------------------------------------------- which bracket */

const pay = makeBracketPay({
    root,
    pending,
    here: () => (id && seen(game) && !game.watch ? { id, saved: game.saved } : null),
    markSaved(ids) {
        for (const number of ids) { const one = read(number); if (seen(one)) write(number, { ...one, saved: true }); }
        if (ids.includes(id)) game.saved = true;
    }
});
const toTop = () => { window.scrollTo({ top: 0 }); document.querySelector('.screen')?.scrollTo({ top: 0 }); };

function open(number, theirs = null) {
    turn += 1;
    clearTimeout(next);
    locked = false;
    id = number;
    friend = theirs;
    bracket = playOf(id);
    fights = bracket.fights;
    game = read(id);
    root.dataset.arena = bracket.arena;
    root.removeAttribute('data-walkover');
    if (!nfl) $('[data-title]').textContent = `No. ${id}: ${bracket.name}`;
    history.replaceState(null, '', nfl && !friend ? location.pathname : `#${id}${friend ? `-${encode(friend)}` : ''}`);
    fillPaper('blank');
    if (seen(game)) finish(false);
    else if (game.shown || game.watch) { if (game.shown && ROUNDS.some(({ from }) => from === game.shown)) { stand(game.shown - 1); rest(); } else round(); } else ask();
}
// The list under the game: which ones are done.
function mark() {
    for (const link of document.querySelectorAll('[data-number]')) {
        const done = seen(read(link.dataset.number));
        link.classList.toggle('done', done);
        link.setAttribute('aria-label', `No. ${link.dataset.number}${done ? ', done' : ''}`);
    }
}

/* ---------------------------------------------------------------- paper and links */

function fillPaper(kind) {
    if (!paper) return;
    const results = kind === 'results';
    const put = (name, text) => { paper.querySelector(`[data-paper-${name}]`).textContent = text; };
    put('kind', results ? 'Animal Bracket: the answers' : 'Animal Bracket');
    put('title', `No. ${id}: ${bracket.name}`);
    put('link', `animalbattlestats.com/animal-bracket#${id}`);
    paper.classList.toggle('results', results);
    for (const line of paper.querySelectorAll('[data-paper-place]')) {
        const place = Number(line.dataset.paperPlace);
        const slug = place < 16 ? bracket.animals[place] : results ? fights[place - 16].winner : null;
        line.textContent = slug ? animals.get(slug).n : '';
    }
    const facts = factsOf(bracket.animals.map((slug) => animals.get(slug)));
    for (const line of paper.querySelectorAll('[data-paper-weight]')) line.textContent = facts[line.dataset.paperWeight].weight;
}
for (const button of document.querySelectorAll('[data-print]')) button.addEventListener('click', () => {
    if (!bracket) return window.print();
    fillPaper(button.dataset.print);
    measure('bracket_print', { bracket: id, paper: button.dataset.print });
    window.print();
});
window.addEventListener('afterprint', () => { if (bracket) fillPaper('blank'); });

const HERE = location.origin + (nfl ? '/nfl-mascots/bracket' : '/animal-bracket');
const linkHere = () => nfl ? { id: 'nfl', friend: decode(/^#nfl-([0-9a-f]{4})$/.exec(location.hash)?.[1]) } : readLink(location.hash, numbers.length);
// Nothing in here says who won.
function text() {
    const { right, count } = score(mine(), fights);
    if (nfl) return `NFL animal playoffs: I got ${count} of ${FIGHTS} right. Can you beat that?`;
    const rows = ROUNDS.map(({ from, to }) => right.slice(from, to).map((yes) => (yes ? '🟩' : '🟥')).join(''));
    return `Animal Bracket No. ${id}, ${bracket.name}: I got ${count} of ${FIGHTS} right\n${rows.join('\n')}`;
}
const give = (words, url, type) => shareGame(words, url, type, $('[data-said]'), 'Copied. Whoever opens it gets the same 16 animals.');

/* ---------------------------------------------------------------- hands */

for (const [place, node] of slots) node.addEventListener('click', () => {
    if (during('pick', 'ready') && place < 30) choose(place >> 1, place & 1);
    else if (during('rest', 'over') && place > 15 && place - 16 < game.shown) replay(place - 16);
});
for (const button of root.querySelectorAll('[data-side-pick]')) button.addEventListener('click', () => choose(at, Number(button.dataset.sidePick)));
for (const [side, name] of SIDES.entries()) show.sides[name].addEventListener('click', () => { if (during('pick')) choose(at, side); });
document.addEventListener('keydown', (event) => {
    if (!during('pick') || event.repeat || event.target.closest('input, dialog, textarea') || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    choose(at, event.key === 'ArrowLeft' ? 0 : 1);
});
$('[data-go]').addEventListener('click', () => { goOn(); if (during('ready', 'rest')) round(); });
$('[data-watch]').addEventListener('click', () => { clearTimeout(next); locked = false; game = { ...fresh(), watch: true }; keep(); round(); });
$('[data-again]').addEventListener('click', () => { write(id, { ...fresh(), saved: game.saved }); open(id, friend); toTop(); });
$('[data-next]')?.addEventListener('click', () => { open(nextOf(id)); toTop(); });
$('[data-share]').addEventListener('click', () => (game.watch ? give('', `${HERE}#${id}`, 'animal_bracket') : give(text(), `${HERE}#${id}-${encode(game.picks)}`, 'animal_bracket')));
$('[data-copy]').addEventListener('click', () => give(nfl ? bracket.name : `Animal Bracket No. ${id}: ${bracket.name}`, `${HERE}#${id}`, 'animal_bracket'));
window.addEventListener('hashchange', () => {
    const link = linkHere();
    if (!link.id || !animals.size) return;
    open(link.id, link.friend);
    toTop();
});

loaded.then(() => {
    if (!animals.size) return say('', 'The animals didn’t load', 'Check your connection and refresh the page.');
    const link = linkHere();
    mark();
    open(link.id || resume(), link.friend);
}).finally(() => answerEarly(root));
