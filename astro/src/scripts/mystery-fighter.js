// Mystery Fighter (/mystery-fighter, components/MysteryFighter.astro): an animal hides in the arena and you send others at it until you
// know who it is. The rules are in lib/mystery.mjs. The arena and the box to type in are the ones of You vs. your chat.
//
// Today's (kept on this device, one a day), one a friend hid (#hidden-<code>), and on /mystery-fighter/unlimited one after the other until
// one gets away (#run-<code>-<how many> is a friend's run, with the same animals).
import { gameLink } from './game-link.js';
import engineModule from '../../../js/battle-engine.js';
import plan from '../../../data/mystery-fighters.json';
import about from '../../../data/animal-clues.json';
import daily from '../../../data/extreme-diff-fighters.json';
import { canFight, fight } from '../lib/extreme-diff.mjs';
import { CODE } from '../lib/again.mjs';
import { dayNumber, untilNext } from '../lib/extreme-diff-day.mjs';
import { FOUND, KINDS, SHAPE_AFTER, TRIES, clues, finishedOn, hiddenOn, hide, homeOf, keepBest, keepGame, keepRun, kindOf, known, newRun, numberOf, runOf, savedGame, savedRun, scoreOf, signs, unhide } from '../lib/mystery.mjs';
import { heavy } from '../lib/tongue.mjs';
import { makeArena } from './extreme-diff-arena.js';
import { makePicker } from './extreme-diff-picker.js';
import { makeMysteryPay } from './mystery-pay.js';
import { preparePrizes } from './load-effects.js';
import { still } from './extreme-diff-show.js';
import { drawThree } from './daily-three.js';
import { toModel } from './fighter.js';
import { loadAnimalIndex, escapeHtml as esc } from './site.js';
import { measure } from './analytics.js';
import { sfx } from './sfx.js';

const engine = engineModule || globalThis.ABSBattleEngine;
const root = document.querySelector('[data-mystery]');
const endless = 'endless' in root.dataset;
const $ = (selector) => root.querySelector(selector);
const arena = makeArena(root);
const { show } = arena;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, still ? 0 : ms));

let animals = new Map();
let models = new Map();
// A clock that runs days behind gets the first one.
const dayNow = () => Math.max(plan.first, dayNumber(Date.now()));
let today = dayNow();
let game = null; // { kind: 'day' | 'friend' | 'run', hidden, tries: [slug], day }
let run = null; // { code, found: [the try that found each one], tries, over }
let dare = null; // a friend's run: { code, found }
let hiding = false; // the box is for an animal to hide, not for one to send
let result = false; // the arena still shows how the last fight ended
let turn = 0; // goes up with every new game, so a fight that is still running knows it is over

/* ---------------------------------------------------------------- words */

const PLACES = {
    africa: ['Africa'], antarctica: ['Antarctica'], asia: ['Asia'], australia: ['Oceania'], europe: ['Europe'],
    'north america': ['N.&nbsp;America', 'North America'], 'south america': ['S.&nbsp;America', 'South America'], sea: ['The sea', 'the sea'], people: ['With people']
};
const FOOD = { animals: ['Animals', 'eats animals'], plants: ['Plants', 'eats plants'], both: ['Both', 'eats animals and plants'] };
const list = (items, word) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${word} ${items.at(-1)}`);
// An animal that lives nearly everywhere: how many continents, instead of all their names.
const continents = (names) => { const { length } = names.filter((name) => !['people', 'sea'].includes(name)); return length > 4 ? length : 0; };
function places(names, word) {
    const lands = names.filter((name) => name !== 'people').map((name) => PLACES[name].at(-1));
    const many = word === 'and' && continents(names);
    return list([...(many ? [`on ${many} continents`] : lands.length ? [`in ${list(lands, word)}`] : []), ...(names.includes('people') ? ['with people'] : [])], word);
}
const an = (name) => `${/^(?!eu)[aeiou]/i.test(name) ? 'an' : 'a'} ${name.toLowerCase()}`;

// What is known by now, as [how sure, words].
function factsOf({ weight, kind, in: home, eats }) {
    const facts = [];
    if (weight.about !== null) facts.push(['yes', `about ${heavy(weight.about)}`]);
    else if (weight.over !== null && weight.under !== null) facts.push(['part', `${heavy(weight.over)} to ${heavy(weight.under)}`]);
    else if (weight.over !== null) facts.push(['part', `heavier than ${heavy(weight.over)}`]);
    else if (weight.under !== null) facts.push(['part', `lighter than ${heavy(weight.under)}`]);
    if (kind.is) facts.push(['yes', an(KINDS[kind.is])]);
    else if (kind.not.length) facts.push(['no', `not ${list(kind.not.map((name) => an(KINDS[name])), 'or')}`]);
    if (eats.is) facts.push(['yes', FOOD[eats.is][1]]);
    else if (eats.not.length) facts.push(['no', 'eats only animals or only plants']);
    // Last, because it can get long.
    if (home.is) facts.push(['yes', `lives ${places(home.is, 'and')}`]);
    else if (home.sure.length) facts.push(['part', `lives ${places(home.sure, 'and')} for sure`]);
    // One of four or more places says next to nothing.
    else if (home.some.length && home.some.length < 4) facts.push(['part', `lives ${places(home.some, 'or')}`]);
    else if (home.not.length) facts.push(['no', `not ${places(home.not, 'or')}`]);
    return facts;
}

/* ---------------------------------------------------------------- the board */

const told = (slug) => {
    const animal = animals.get(slug);
    return { animal, ...fight(engine, models.get(slug), models.get(game.hidden.s), root.dataset.arena), clues: clues(animal, game.hidden, about) };
};
const missed = () => game.tries.filter((slug) => slug !== game.hidden.s);
const found = () => game.tries.at(-1) === game.hidden.s;
const over = () => found() || game.tries.length >= TRIES;

const ARROW = { heavier: ['▲', 'heavier'], lighter: ['▼', 'lighter'], same: ['', 'about the same'] };
function rowOf(slug) {
    const animal = animals.get(slug);
    const who = `<span><img src="${animal.i}" width="48" height="32" alt=""><b${/\S{11}/.test(animal.n) ? ' class="long"' : ''}>${esc(animal.n)}</b></span>`;
    if (animal === game.hidden) return `<li class="mf-row">${who}<span class="yes"><b>Found</b></span><span class="yes"><b>${heavy(animal.w)}</b></span>${['kind', 'in', 'eats'].map((name) => `<span class="yes">${wordOf(name, animal)}</span>`).join('')}</li>`;
    const { end, hp, clues: match } = told(slug);
    const [arrow, words] = ARROW[match.weight];
    return `<li class="mf-row">${who}<span class="${end === 'win' ? 'won' : 'lost'}"><b>${end === 'win' ? 'Won' : end === 'draw' ? 'Both fell' : 'Lost'}</b>${hp ? `<small>by ${hp} HP</small>` : ''}</span>`
        + `<span class="${match.weight === 'same' ? 'yes' : 'no'}">${arrow ? `<i aria-hidden="true">${arrow}</i>` : ''}<small>${words}</small></span>`
        + `${['kind', 'in', 'eats'].map((name) => `<span class="${match[name]}">${wordOf(name, animal)}</span>`).join('')}</li>`;
}
// Smaller letters for more than one place, or a word that wouldn't fit a phone's column.
function wordOf(name, animal) {
    const where = about[animal.s].in;
    const many = name === 'in' && continents(where);
    const words = name === 'kind' ? [KINDS[kindOf(animal)]] : name === 'eats' ? [FOOD[about[animal.s].eats][0]]
        : many ? [`${many} continents`, ...(where.includes('people') ? [PLACES.people[0]] : [])] : where.map((place) => PLACES[place][0]);
    return `<b${words.length > 1 || (words[0].length > 8 && !words[0].includes(' ')) || many ? ' class="many"' : ''}>${words.join('<br>')}</b>`;
}
function drawFacts(before = []) {
    const facts = factsOf(known(missed().map((slug) => ({ animal: animals.get(slug), clues: clues(animals.get(slug), game.hidden, about) })), about));
    const node = $('[data-facts]');
    node.innerHTML = facts.map(([, words]) => `<li${before.length && !before.includes(words) ? ' class="fresh"' : ''}>${esc(words)}</li>`).join('');
    node.hidden = !facts.length || over();
    $('[data-ask]').hidden = facts.length > 0;
    return facts.map(([, words]) => words);
}
let facts = [];
function drawLeft() {
    const left = TRIES - game.tries.length;
    $('[data-left]').textContent = left === 1 ? 'Last try' : `${left} tries left`;
    $('[data-left]').classList.toggle('few', left < 3);
}
function drawBoard() {
    $('[data-rows]').innerHTML = [...game.tries].reverse().map(rowOf).join('');
    facts = drawFacts();
    drawLeft();
}
// The new row turns over one answer at a time.
async function addRow(slug) {
    const now = turn;
    $('[data-rows]').insertAdjacentHTML('afterbegin', rowOf(slug));
    const cells = [...$('[data-rows]').firstElementChild.children].slice(1);
    if (!still) for (const cell of cells) cell.classList.add('wait');
    for (const cell of cells) {
        cell.classList.remove('wait');
        if (still) continue;
        cell.animate([{ transform: 'rotateX(88deg)' }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
        sfx.flip();
        await pause(190);
        if (now !== turn) return;
    }
}

/* ---------------------------------------------------------------- the arena */

// Who hides: a "?", its black shape after enough misses, or the animal itself.
function hidden(state = missed().length >= SHAPE_AFTER ? 'shape' : 'ask') {
    arena.setFighter('them', state === 'ask' ? null : game.hidden);
    show.sides.them.classList.toggle('shape', state === 'shape');
    show.sides.them.classList.toggle('back', state === 'out');
    if (state !== 'out') {
        $('[data-tag="them"] b').textContent = '???';
        $('[data-tag="them"] small').textContent = '';
    }
}
// Both on their feet again, with full health.
function stand(mine = null, maybe = false) {
    show.reset();
    hidden();
    arena.setFighter('you', mine, { maybe });
    root.classList.toggle('alone', !mine);
    for (const side of ['you', 'them']) {
        show.sides[side].style.setProperty('--s', 1);
        show.health(side, 100);
    }
    result = false;
}

/* ---------------------------------------------------------------- one try */

const picker = makePicker(root, {
    blocked(slug) {
        if (hiding) return '';
        if (game.tries.includes(slug)) return 'Sent already';
        return canFight(animals.get(slug), root.dataset.arena) ? '' : root.dataset.arena === 'water' ? 'Can’t fight underwater' : 'Can’t fight on land';
    },
    look(animal) {
        if (hiding) return arena.setFighter('them', animal);
        if (root.dataset.phase !== 'pick' || (result && !animal)) return;
        if (result) stand();
        arena.setFighter('you', animal, { maybe: Boolean(animal) });
        root.classList.toggle('alone', !animal);
    },
    pick: (slug) => (hiding ? hideIt(slug) : send(slug)),
    hint: () => (hiding ? 'Make it tricky.' : game.tries.length ? '' : 'Start with one you know well.')
});

function ask(focus = !picker.touch()) {
    root.dataset.phase = 'pick';
    $('[data-pick]').hidden = false;
    picker.open(hiding ? 'Which animal hides?' : 'Type any animal', { focus });
}

async function send(slug) {
    const now = turn;
    const mine = animals.get(slug);
    if (!game.tries.length) measure('mystery_start', { game: game.kind });
    game.tries.push(slug);
    if (game.kind === 'day' && over()) preparePrizes();
    if (game.kind === 'day') keepGame(game.day, game.tries, { over: over() }); else if (game.kind === 'run') keepTry(); else keepExtra();
    $('[data-pick]').hidden = picker.touch();
    $('[data-input]').value = '';
    $('[data-list]').replaceChildren();
    arena.calm();
    stand(mine);
    root.dataset.phase = 'fight';
    if (found()) return itsYou(now);
    const how = told(slug);
    // Two blows in the first two fights, one in the others.
    await arena.brawl(how, `${game.hidden.s}:${slug}`, { quick: game.tries.length > 2 ? 1 : 2 });
    if (now !== turn) return;
    // Who won is there to see. What counts is that it isn't this one.
    show.stamp('Not it', 'loss');
    if (how.end === 'win') sfx.impact(); else sfx.lose();
    result = true;
    await addRow(slug);
    if (now !== turn) return;
    facts = drawFacts(facts);
    drawLeft();
    $('[data-tell]').textContent = `${mine.n} ${how.end === 'win' ? 'won' : how.end === 'draw' ? 'and the hidden one both fell' : 'lost'}. So far: ${facts.join(', ')}.`;
    if (over()) { await pause(900); return now === turn && finish(true); }
    ask();
    // It gets up again, and after enough misses its shape is there.
    await pause(1500);
    if (now === turn && result && root.dataset.phase === 'pick') stand();
}

// The animal that was sent is the one that hides.
async function itsYou(now) {
    show.enter('you');
    sfx.whoosh();
    await pause(520);
    show.hush(true);
    for (let beat = 0; beat < 2; beat += 1) { sfx.heartbeat(); await pause(480); }
    show.hush(false);
    if (now !== turn) return;
    hidden('out');
    show.impact(1.2, 72);
    sfx.crit();
    show.stamp('Found', 'extreme');
    await pause(260);
    sfx.win();
    show.confetti(70);
    show.cameras(14);
    await addRow(game.hidden.s);
    await pause(700);
    if (now === turn) finish(true);
}

/* ---------------------------------------------------------------- the end */

const pay = makeMysteryPay({
    root,
    today: () => today,
    finishedOn: (day) => finishedOn(day, plan),
    markSaved: (days) => { for (const day of days) keepGame(day, savedGame(day).tries, { saved: true }); },
    // The account's own game for today takes the place of the one on this device.
    take({ day, tries }) {
        keepGame(day, tries, { saved: true });
        if (animals.size && game?.kind === 'day') open();
    }
});

async function finish(fresh) {
    const now = turn;
    const { hidden: animal, kind } = game;
    const tries = game.tries.length;
    picker.close();
    $('[data-pick]').hidden = true;
    show.reset();
    hidden('out');
    root.classList.remove('alone');
    root.dataset.phase = 'over';
    drawFacts();
    $('[data-ask]').hidden = true;
    $('[data-end]').hidden = false;
    $('[data-end-title]').textContent = animal.n;
    $('[data-end-line]').textContent = found() ? (tries === 1 ? 'Found on the first try. how' : `Found on try ${tries}`) : `${TRIES} tries and it got away`;
    $('[data-share-word]').textContent = kind === 'friend' ? 'Hide one yourself' : 'Send to a friend';
    if (kind === 'run') tellRun();
    // Not every animal is one the other daily game can ask about.
    const asks = daily.land.includes(animal.s) || daily.water.includes(animal.s);
    $('[data-end-next]').href = asks ? `/extreme-diff#${animal.s}` : `/compare?a=${animal.s}`;
    $('[data-end-next]').hidden = false;
    $('[data-said]').textContent = '';
    drawUntil();
    drawThree();
    if (kind === 'day') pay.show(fresh); else pay.hide();
    gameLink($('[data-end-line]'), tries ? {
        game: 'mystery', d: game.day, tries: game.tries, code: kind === 'day' ? undefined :
            kind === 'friend' ? 'friend-' + hide(animal.s) : run.code + '-' + (run.found.length - Number(found()))
    } : null, { tries: game.tries, found: found() }, fresh);
    if (fresh) {
        measure('mystery_finish', { game: kind, found: found() ? 1 : 0, tries });
        $('[data-end-title]').focus({ preventScroll: true });
        picker.toTop();
    }
    // The animal's own fact, read only now: the file has everything about all of them.
    const words = await import('../../../data/animal-words.json').catch(() => null);
    const fact = (words?.default || words)?.[animal.s]?.facts?.[0];
    if (now !== turn || !fact) return;
    $('[data-end-fact]').innerHTML = `${esc(fact)} <a class="link" href="/stats/${animal.s}">More about it</a>`;
    $('[data-end-fact]').hidden = false;
}
// Today's animal, when it is still out there (or a new day has begun meanwhile), or how long until the next one.
function drawUntil() {
    if (root.dataset.phase !== 'over') return;
    const open = endless ? !finishedOn(dayNow(), plan) : dayNow() > today || (game.kind !== 'day' && !finishedOn(today, plan));
    $('[data-until]').hidden = open || endless;
    $('[data-today]').hidden = !open;
    $('[data-until]').textContent = `The next one hides in ${untilNext(Date.now())}.`;
}

// Nothing in here gives the animal away.
function text() {
    const rows = game.tries.map((slug) => (slug === game.hidden.s ? FOUND : signs(told(slug))));
    const how = found() ? `found it on try ${game.tries.length} of ${TRIES}` : 'it got away from me';
    return `Mystery Fighter No. ${numberOf(game.day, plan)}: ${how}\n${rows.join('\n')}`;
}
async function give(words, url, type) {
    const say = (line) => { $('[data-said]').textContent = line; };
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ text: words, url }); measure('share', { method: 'native', content_type: type }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try {
        await navigator.clipboard.writeText(`${words}\n${url}`);
        measure('share', { method: 'copy', content_type: type });
        say('Copied. Paste it to anybody.');
    } catch { say(url); }
}
const HERE = `${location.origin}/mystery-fighter`;
$('[data-share]').addEventListener('click', () => {
    if (game.kind === 'day') return give(text(), HERE, 'mystery_fighter');
    if (game.kind !== 'run') return startHiding();
    const { code, found: all } = run;
    const how = all.length ? `${all.length} in a row, ${scoreOf(all).toLocaleString('en-US')} points` : 'the first one got away from me';
    return give(`Guess the animal: ${how}\n${FOUND.repeat(Math.min(all.length, 20))}${run.over ? '💀' : ''}\nYou get the same animals. Can you beat it?`, `${HERE}/unlimited#run-${code}-${all.length}`, 'mystery_run');
});

/* ---------------------------------------------------------------- one for a friend */

function startHiding() {
    turn += 1;
    hiding = true;
    root.classList.add('hiding', 'alone');
    root.dataset.phase = 'pick';
    show.reset();
    show.sides.them.classList.remove('shape', 'back');
    for (const side of ['you', 'them']) arena.setFighter(side, null);
    $('[data-which]').textContent = '';
    $('[data-end]').hidden = true;
    $('[data-board]').hidden = true;
    $('[data-ask]').hidden = false;
    $('[data-ask]').textContent = `Pick an animal to hide. Your friend gets ${TRIES} tries to find it.`;
    picker.toTop();
    ask(true);
}
function hideIt(slug) {
    hiding = false;
    const animal = animals.get(slug);
    begin('friend', animal);
    // The one who hid it already knows it, so it stands there and the link goes out.
    $('[data-board]').hidden = true;
    finish(false);
    $('[data-which]').textContent = 'Hidden by you';
    $('[data-end-line]').textContent = 'It’s hidden. Nobody else knows.';
    $('[data-share-word]').textContent = 'Send the link';
    $('[data-end-next]').hidden = true;
    game.kind = 'sent';
    give(`I hid an animal. You get ${TRIES} tries to find it.`, `${HERE}#hidden-${hide(slug)}`, 'mystery_friend');
}

/* ---------------------------------------------------------------- which game */

/* ---- one after the other, until one gets away */

const inRow = (count) => `${count} in a row`;
function keepTry() {
    run.tries = game.tries;
    if (found()) { run.found = [...run.found, game.tries.length]; run.tries = []; }
    run.over = !found() && over();
    keepRun(run.over ? null : { code: run.code, found: run.found, tries: run.tries });
}
// How the run stands, below the animal that was just found or got away
function tellRun() {
    const count = run.found.length;
    const { best, more } = keepBest(run.found);
    const theirs = dare?.code === run.code ? dare.found : null;
    const beaten = theirs === null ? '' : count > theirs ? ` You beat your friend’s ${theirs}.` : run.over ? ` Your friend got ${theirs}.` : '';
    $('[data-run]').textContent = `${count ? `${inRow(count)}, ${scoreOf(run.found).toLocaleString('en-US')} points.` : 'Nothing found this time.'}${beaten || (more ? ' Your best run so far.' : best.found > count ? ` Your best: ${best.found}.` : '')}`;
    $('[data-another]').textContent = run.over ? 'Play again' : 'Next animal';
}
function next() {
    if (!run || run.over) run = { code: newRun(today, plan), found: [], tries: [] };
    const order = runOf(run.code, plan).filter((slug) => animals.has(slug));
    begin('run', animals.get(order[run.found.length % order.length]), run.tries);
}
function openRun() {
    const [, code, count] = new RegExp(`^#run-(${CODE})-(\\d{1,3})$`).exec(location.hash) || [];
    dare = code ? { code, found: Number(count) } : null;
    run = savedRun();
    if (code && run?.code !== code) run = { code, found: [], tries: [] };
    if (run) run.tries = run.tries.filter((slug) => animals.has(slug));
    next();
}

// A friend's animal goes on after a reload in this tab. Not on another day, and not once it is over.
const EXTRA = 'abs-mystery-extra';
function keepExtra() {
    try {
        if (game.kind === 'day' || over()) sessionStorage.removeItem(EXTRA);
        else sessionStorage.setItem(EXTRA, JSON.stringify({ day: today, kind: game.kind, code: hide(game.hidden.s), tries: game.tries }));
    } catch { /* storage is blocked */ }
}
function extra() {
    try {
        const { day, kind, code, tries } = JSON.parse(sessionStorage.getItem(EXTRA));
        const animal = animals.get(unhide(code));
        if (day === today && animal) return { kind, animal, tries: tries.filter((slug) => animals.has(slug)) };
    } catch { /* there is none, or storage is blocked */ }
    return null;
}

function begin(kind, animal, tries = []) {
    turn += 1;
    hiding = false;
    root.classList.remove('hiding');
    game = { kind, hidden: animal, tries: [...tries], day: today };
    root.dataset.arena = homeOf(animal);
    $('[data-which]').textContent = kind === 'day' ? `Today, No. ${numberOf(today, plan)}` : kind === 'friend' ? 'From a friend'
        : run.found.length ? inRow(run.found.length) : dare?.found ? `Beat ${inRow(dare.found)}` : 'Unlimited';
    $('[data-ask]').textContent = `${kind === 'friend' ? 'Guess the animal a friend hid' : 'Guess the hidden animal'}${root.dataset.arena === 'water' ? ' underwater' : ''}. Send others to fight it, and every fight tells you more.`;
    $('[data-end]').hidden = true;
    $('[data-end-fact]').hidden = true;
    $('[data-board]').hidden = false;
    if (kind !== 'run') keepExtra();
    drawBoard();
    if (over()) return finish(false);
    stand();
    ask();
}
function open() {
    today = dayNow();
    if (endless) return openRun();
    const theirs = animals.get(unhide(/^#hidden-([a-z-]+)$/.exec(location.hash)?.[1]));
    const left = extra();
    if (theirs) return begin('friend', theirs, left?.kind === 'friend' && left.animal === theirs ? left.tries : []);
    begin('day', animals.get(hiddenOn(today, plan)), savedGame(today).tries.filter((slug) => animals.has(slug)));
}
if (endless) $('[data-another]').addEventListener('click', () => { next(); picker.toTop(); });
$('[data-hide]').addEventListener('click', startHiding);
if (!endless) {
    $('[data-today]').addEventListener('click', () => {
        try { sessionStorage.removeItem(EXTRA); } catch { /* storage is blocked */ }
        history.replaceState(null, '', location.pathname);
        picker.toTop();
        open();
    });
}
addEventListener('hashchange', open);
setInterval(drawUntil, 20000);

loadAnimalIndex().then((all) => {
    const roster = all.filter(({ s }) => about[s]);
    animals = new Map(roster.map((animal) => [animal.s, animal]));
    models = new Map(roster.map((animal) => [animal.s, toModel(animal)]));
    picker.load(roster);
    open();
}, () => { $('[data-ask]').textContent = 'The animals didn’t load. Refresh the page to try again.'; });
