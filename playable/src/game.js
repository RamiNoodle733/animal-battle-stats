// Extreme Diff, the endless edition: one page that needs nothing from outside. The rules of a run are in run.mjs, the arena is
// stage.js, and host.js is the only file that knows where the game runs. The fights, the jokes and the moves are the site's own.
import engineModule from '../../js/battle-engine.js';
import { lookUp, spelledLike } from '../../astro/src/lib/animal-names.mjs';
import { comments, pinned, speakAs, taunt } from '../../astro/src/lib/extreme-diff-comments.mjs';
import { TONGUES, count, heavy, named, one, say, speak, tongueFor } from '../../astro/src/lib/tongue.mjs';
import { makeTongue } from '../../astro/src/lib/tongue-finder.mjs';
import { still } from '../../astro/src/scripts/extreme-diff-show.js';
import { toModel } from '../../astro/src/scripts/fighter.js';
import { hush, sfx, silence } from '../../astro/src/scripts/sfx.js';
import { example, photos, pools, roster } from '../made/data.js';
import { host } from './host.js';
import { NOBODY, SECONDS, canFight, deal, fight, nearest, newRun, nothing, opened, settle, titleOf, zoneFrom } from './run.mjs';
import { escapeHtml as esc, searchAnimals } from './site.js';
import { makeStage } from './stage.js';
import { clock, hold } from './steady.js';

const root = document.querySelector('[data-extreme]');
const $ = (selector) => root.querySelector(selector);
const all = (selector) => [...root.querySelectorAll(selector)];
const touch = matchMedia('(pointer: coarse)');
const input = $('[data-input]');
const list = $('[data-list]');
const engine = engineModule || globalThis.ABSBattleEngine;
const field = { engine, pools, models: { land: new Map(), water: new Map() } };
for (const animal of roster) for (const arena of ['land', 'water']) if (canFight(animal, arena)) field.models[arena].set(animal.s, toModel(animal));

let animals = new Map(roster.map((animal) => [animal.s, animal]));
let people = roster; // the same animals with their names in this language
let search = null; // another language's own search
const stage = makeStage(root, () => animals);
const { show } = stage;

let saved = nothing();
let run = null;
let round = null; // { slug, arena, zone, hand }
let said = new Set(); // jokes that were heard in this run
let fresh = []; // animals that won for the first time in this run
let matches = [];
let active = -1;
let startedAt = 0;
let ticking = 0;

function screen(name, phase = name) {
    for (const node of all('[data-screen]')) node.hidden = node.dataset.screen !== name;
    root.dataset.phase = phase;
    window.scrollTo({ top: 0 });
}
const only = (name) => { for (const part of ['pick', 'chat', 'verdict']) $(`[data-${part}]`).hidden = part !== name; };
const keep = () => host.save(JSON.stringify(saved));

/* ---------------------------------------------------------------- the first screen */

function intro() {
    const going = saved.run && saved.run.fights > 0;
    screen('intro');
    $('[data-play]').textContent = going ? say('Keep going: fight {n}', { n: saved.run.fights + 1 }) : say('Play');
    const known = saved.runs > 0 || going;
    $('[data-example]').hidden = known;
    $('[data-kept]').hidden = !known;
    $('[data-best]').textContent = count(saved.best);
    counted();
}
// How many letters its longest word has. The style sheet makes the letters as small as that needs. A Japanese name may break.
const wide = ({ n }) => `style="--w:${/[\u3040-\u9fff]/.test(n) ? 9 : Math.max(...n.split(/\s|(?<=-)/).map((word) => word.length))}"`;
const counted = () => { for (const node of all('[data-shelf-count]')) node.textContent = `${saved.won.length} / ${roster.length}`; };
function drawExample() {
    $('[data-cards]').innerHTML = example.map(({ slug, end, hp, grade, points }) => {
        const animal = animals.get(slug);
        return `<li class="g-${grade}" ${wide(animal)}><img src="${animal.i}" width="64" height="48" alt=""><b>${esc(animal.n)}</b><small>${end === 'win' ? `${hp} HP` : esc(say('Cooked'))}</small><strong>${points ? `+${points}` : '0'}</strong></li>`;
    }).join('');
}

function play() {
    run = saved.run || newRun(`${Date.now().toString(36)}${Math.floor(Math.random() * 1e6)}`);
    said = new Set();
    fresh = [];
    startRound();
}

/* ---------------------------------------------------------------- picking */

function drawTop() {
    [...$('[data-lives]').children].forEach((pip, index) => pip.classList.toggle('gone', index >= run.lives));
    $('[data-lives]').setAttribute('aria-label', say('Lives: {n}', { n: run.lives }));
    $('[data-count]').textContent = say('Fight {n}', { n: run.fights + (root.dataset.phase === 'pick' ? 1 : 0) });
    $('[data-score]').textContent = count(run.score);
}

function startRound() {
    round = deal(run, field);
    const them = animals.get(round.slug);
    const wet = round.arena === 'water';
    root.dataset.arena = round.arena;
    root.style.setProperty('--zone', round.zone);
    screen('game', 'pick');
    only('pick');
    drawTop();
    $('[data-ask]').innerHTML = say(wet ? 'Who <b>barely</b> beats {them} underwater?' : 'Who <b>barely</b> beats {them}?', { them: esc(one(them.n)) });
    $('[data-rule]').textContent = say('Win with {n} HP left or less', { n: round.zone });
    stage.faceOff(null, them);
    $('[data-soon]').textContent = '';
    input.value = '';
    input.disabled = false;
    suggest();
    if (!touch.matches) input.focus({ preventScroll: true });
    show.enter('them');
    const at = run.fights;
    const shrunk = at > 0 && zoneFrom(at + 1) < zoneFrom(at);
    $('[data-rule]').classList.toggle('new', shrunk);
    if (shrunk && !still) bars.animate([{ transform: 'none' }, { transform: 'scale(1.06)' }, { transform: 'none' }], { duration: 420, delay: 250 });
    setTimeout(() => { if (root.dataset.phase === 'pick' && run.fights === at) show.speak(taunt('start', { them, wet })); }, 520);
    for (const slug of round.hand) new Image().src = animals.get(slug).i;
    startedAt = clock();
    lastSecond = null;
    clearInterval(ticking);
    ticking = setInterval(tick, 200);
    tick();
}
const bars = $('[data-bar="you"]');

let lastSecond = null;
function tick() {
    const left = Math.max(0, SECONDS - (clock() - startedAt) / 1000);
    const seconds = Math.ceil(left);
    const face = $('[data-clock]');
    face.style.setProperty('--left', (left / SECONDS).toFixed(3));
    face.classList.toggle('low', seconds <= 5);
    if (seconds !== lastSecond) {
        face.querySelector('b').textContent = seconds;
        if (seconds === 10 && lastSecond !== null) {
            $('[data-soon]').textContent = say('10 seconds left');
            show.speak(taunt('late', { them: animals.get(round.slug) }));
        }
        if (seconds <= 5 && seconds > 0 && lastSecond !== null) sfx.countdown();
        lastSecond = seconds;
    }
    // Time's up: an animal already picked out in the list still gets to fight.
    if (left <= 0) send(input.value.trim().length > 1 && matches[active] && !blocked(matches[active]) ? matches[active].s : null);
}

// Why an animal can't enter this fight, or nothing when it can.
function blocked(animal) {
    if (animal.s === round.slug) return say('That’s who you’re fighting');
    const back = run.used.lastIndexOf(animal.s);
    if (back >= 0) return say('Needs a rest');
    if (!field.models[round.arena].has(animal.s)) return say(round.arena === 'water' ? 'Can’t fight underwater' : 'Can’t fight on land');
    return '';
}

// Six cards: what the letters found, or this fight's hand while nothing is typed.
function suggest() {
    const query = input.value.trim();
    if (!query) {
        matches = round.hand.map((slug) => animals.get(slug));
        active = -1;
    } else {
        let { found, word, sure } = search ? search(query) : lookUp(people, query, searchAnimals);
        if (!found.length && !search) found = spelledLike(people, query);
        // Animals that can enter come first, then the one with that name, then whole words: "bear" means a Polar Bear before a Bearded Vulture.
        const rank = (animal) => (blocked(animal) ? 4 : 0) + (animal === sure ? 0 : animal.n.toLowerCase().split(/[\s-]+/).includes(word) ? 1 : 2);
        matches = found.sort((a, b) => rank(a) - rank(b)).slice(0, 6);
        active = 0;
    }
    list.innerHTML = matches.map((animal, index) => {
        const why = blocked(animal);
        return `<li ${wide(animal)} role="option" id="option-${index}" data-slug="${animal.s}" aria-selected="false"${why ? ' aria-disabled="true"' : ''}><img src="${animal.i}" width="72" height="54" alt=""><b>${esc(animal.n)}</b><small>${esc(why || heavy(animal.w))}</small></li>`;
    }).join('');
    input.setAttribute('aria-expanded', String(matches.length > 0));
    $('[data-hint]').textContent = matches.length ? '' : say('No animal by that name. Try another.');
    highlight();
}
function highlight(over = matches[active]) {
    [...list.children].forEach((item, index) => item.setAttribute('aria-selected', String(index === active)));
    if (matches[active]) input.setAttribute('aria-activedescendant', `option-${active}`);
    else input.removeAttribute('aria-activedescendant');
    const ready = over && !blocked(over) ? over : null;
    stage.setFighter('you', ready, Boolean(ready));
    stage.setSizes(ready, animals.get(round.slug));
}
function choose(slug) {
    const animal = animals.get(slug);
    if (!animal || root.dataset.phase !== 'pick') return;
    if (!blocked(animal)) return void send(slug);
    sfx.error();
    if (!still) [...list.children].find((item) => item.dataset.slug === slug)?.animate([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 200 });
}

/* ---------------------------------------------------------------- the fight */

async function send(slug) {
    if (root.dataset.phase !== 'pick') return;
    clearInterval(ticking);
    root.dataset.phase = 'fight';
    root.classList.remove('typing');
    input.blur();
    input.disabled = true;
    show.speak('');
    const [mine, them] = [slug ? animals.get(slug) : null, animals.get(round.slug)];
    const result = slug ? fight(engine, field.models[round.arena].get(slug), field.models[round.arena].get(round.slug), round.arena) : NOBODY;
    const near = nearest(run, round, field, slug);
    const words = `${run.seed}:${run.fights}:${slug}:${round.slug}`;
    const outcome = settle(run, round, slug, result);
    run = outcome.run;
    // Kept before the show starts, so closing the game never takes a loss back.
    const first = outcome.landed && !saved.won.includes(slug);
    const record = run.score > saved.best;
    if (first) { saved.won.push(slug); fresh.push(slug); }
    Object.assign(saved, { best: Math.max(saved.best, run.score), run: run.lives > 0 ? run : null, runs: saved.runs + (run.lives > 0 ? 0 : 1) });
    keep();
    if (record) host.score(saved.best);

    only('chat');
    const fighting = [slug, round.slug];
    stage.setFighter('you', mine);
    stage.setSizes(mine, them);
    if (mine) await stage.brawl(result, words, fighting);
    else await stage.nobody(fighting);
    stage.announce(result, outcome.landed);
    root.dataset.phase = 'verdict';
    drawTop();
    if (outcome.healed && !still) $('[data-lives]').children[run.lives - 1].animate([{ transform: 'scale(2.6)' }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.3,1.4,.5,1)' });
    only('verdict');
    $('[data-verdict]').className = `verdict g-${outcome.landed ? result.grade : 'loss'}`;
    $('[data-line]').innerHTML = `<b>${outcome.points ? `+${outcome.points}` : '0'}</b><span>${headline(result, mine, them, outcome.row)}</span>`;
    const lines = [];
    if (outcome.healed) lines.push(`<b>${esc(say('You get a life back.'))}</b>`);
    if (!outcome.landed) lines.push(`<b>${esc(say(result.end === 'win' ? 'Too easy. That costs a life.' : 'That costs a life.'))}</b>`);
    $('[data-note]').innerHTML = lines.join(' ');
    const beaten = result.end === 'win' && (!near.length || near[0].hp >= result.hp);
    $('[data-near-title]').textContent = say(beaten ? 'Nobody gets closer. Next best:' : 'Closest wins you missed:');
    $('[data-near]').innerHTML = near.map((other) => { const animal = animals.get(other.slug); return `<li ${wide(animal)}><img src="${animal.i}" width="96" height="64" alt=""><b>${esc(animal.n)}</b><small>${other.hp} HP</small></li>`; }).join('');
    $('[data-comments]').innerHTML = talk(words, { result, mine, them, wet: round.arena === 'water', said }).map(comment).join('');
    const next = $('[data-next]');
    next.textContent = run.lives > 0 ? say('Next fight') : say('See your score');
    next.focus({ preventScroll: true });
}
function headline(result, mine, them, row) {
    if (result.end === 'none') return esc(say('You ran out of time'));
    if (result.end === 'draw') return esc(say('Both hit the floor. Nobody wins'));
    if (result.end === 'loss') return esc(say('{animal} won with {n} HP left', { animal: them.n, n: result.hp }));
    const line = result.hp === 1 ? '{animal} won with {n} HP left. Perfect' : '{animal} won with {n} HP left';
    return say(row > 1 ? `${line}. <em>{row} in a row</em>` : line, { animal: esc(mine.n), n: result.hp, row });
}
// Two of them, by animals this game has a photo of.
function talk(words, about) {
    let most = [];
    for (let turn = 0; turn < 9 && most.length < 2; turn += 1) {
        const here = comments({ words: `${words}:${turn}`, ...about }).filter(({ slug }) => animals.has(slug));
        if (here.length > most.length) most = here;
    }
    return most;
}
function comment({ slug, name = null, text }) {
    const animal = animals.get(slug);
    return `<li><img src="${animal.i}" width="40" height="40" alt=""><p><b>${esc(name || animal.n)}</b>${esc(text)}</p></li>`;
}
function next() {
    if (root.dataset.phase !== 'verdict') return;
    if (run.lives > 0) startRound(); else over();
}

/* ---------------------------------------------------------------- the end of a run */

function over() {
    screen('over');
    const { key, title } = titleOf(run.fights - 1);
    $('[data-title]').textContent = say(title);
    const record = run.score > 0 && run.score >= saved.best;
    $('[data-over-best]').textContent = record ? say('New best run') : `${say('Best run')}: ${count(saved.best)}`;
    $('[data-over-best]').classList.toggle('new', record);
    const lines = [say('You got to fight {n}.', { n: run.fights })];
    if (run.close) lines.push(say('Closest win: {animal} against {them}, {n} HP left.', { animal: animals.get(run.close.slug).n, them: animals.get(run.close.foe).n, n: run.close.hp }));
    if (fresh.length) lines.push(say('New animals for you: {n}', { n: fresh.length }));
    $('[data-over-text]').innerHTML = lines.map((line) => `<span>${esc(line)}</span>`).join('');
    const line = pinned(key, []);
    $('[data-pinned]').innerHTML = comment({ ...line, slug: animals.has(line.slug) ? line.slug : run.used.at(-1) || round.slug });
    counted();
    const total = $('[data-total]');
    total.textContent = count(run.score);
    if (!still) {
        const from = clock();
        const frame = () => {
            const t = Math.min(1, (clock() - from) / 900);
            total.textContent = count(Math.round(run.score * (1 - (1 - t) ** 3)));
            if (t < 1 && root.dataset.phase === 'over') requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
    }
    $('[data-title]').focus({ preventScroll: true });
}

/* ---------------------------------------------------------------- your animals, and thanks */

let from = 'intro';
function aside(name) {
    from = root.dataset.phase;
    if (name === 'shelf') {
        // By weight, like the fights. One that hasn't won yet is only a shape.
        $('[data-wall]').innerHTML = [...animals.values()].sort((a, b) => a.w - b.w).map((animal) => {
            const has = saved.won.includes(animal.s);
            return `<li class="${has ? '' : 'none'}" ${wide(animal)}><img src="${animal.i}" width="72" height="54" loading="lazy" alt="">${has ? `<b>${esc(animal.n)}</b>` : '<b>?</b>'}</li>`;
        }).join('');
        counted();
    } else if (!$('[data-photos]').childElementCount) {
        $('[data-photos]').innerHTML = photos.map(({ s, by, license }) => `<li><b>${esc(animals.get(s).n)}</b> ${esc(by)}, ${esc(license)}</li>`).join('');
    }
    screen(name);
    $(`[data-screen="${name}"] [data-back]`).focus({ preventScroll: true });
}

/* ---------------------------------------------------------------- wiring */

$('[data-play]').addEventListener('click', play);
$('[data-replay]').addEventListener('click', play);
$('[data-next]').addEventListener('click', next);
for (const button of all('[data-shelf]')) button.addEventListener('click', () => aside('shelf'));
for (const button of all('[data-credits]')) button.addEventListener('click', () => aside('credits'));
for (const button of all('[data-back]')) button.addEventListener('click', () => screen(from));
document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && ['shelf', 'credits'].includes(root.dataset.phase)) screen(from);
    if (root.dataset.phase === 'fight' && !event.repeat && [' ', 'Enter'].includes(event.key)) stage.hurryUp();
});
$('[data-pit]').addEventListener('click', () => { if (root.dataset.phase === 'fight') stage.hurryUp(); });
$('[data-pick]').addEventListener('submit', (event) => { event.preventDefault(); if (matches[active]) choose(matches[active].s); });
input.addEventListener('input', suggest);
input.addEventListener('keydown', (event) => {
    if ((event.key !== 'ArrowDown' && event.key !== 'ArrowUp') || !matches.length) return;
    event.preventDefault();
    active = event.key === 'ArrowDown' ? (active + 1) % matches.length : (active <= 0 ? matches.length : active) - 1;
    highlight();
});
// On a phone the keyboard covers the lower half, and not every app says so. While somebody types, the box and its cards
// stand at the top and the arena waits below.
input.addEventListener('focus', () => { if (touch.matches) { root.classList.add('typing'); show.speak(''); } });
input.addEventListener('blur', () => root.classList.remove('typing'));
list.addEventListener('pointerdown', (event) => event.preventDefault()); // keeps the keyboard where it is
list.addEventListener('mousedown', (event) => event.preventDefault());
list.addEventListener('click', (event) => { const item = event.target.closest('[data-slug]'); if (item) choose(item.dataset.slug); });
// A mouse over a card shows that animal in the arena.
list.addEventListener('pointerover', (event) => { const item = event.pointerType === 'mouse' && event.target.closest('[data-slug]'); if (item && root.dataset.phase === 'pick') highlight(animals.get(item.dataset.slug)); });
list.addEventListener('pointerleave', () => { if (root.dataset.phase === 'pick') highlight(); });
const fit = () => root.style.setProperty('--tall', `${Math.round(window.visualViewport.height)}px`);
if (window.visualViewport) { window.visualViewport.addEventListener('resize', fit); fit(); }

window.addEventListener('error', () => host.trouble());
window.addEventListener('unhandledrejection', () => host.trouble());

/* ---------------------------------------------------------------- starting */

async function learn() {
    const code = tongueFor(await host.language());
    if (code === 'en' || !Object.hasOwn(TONGUES, code)) return;
    try {
        const file = await (await fetch(`words/${code}.json`)).json();
        speak(code, file);
        speakAs(file.jokes);
        people = named(roster);
        animals = new Map(people.map((animal) => [animal.s, animal]));
        search = makeTongue(people, file, code).lookUp;
        document.documentElement.lang = code;
        for (const [weight, name] of Object.entries(file.fonts || {})) document.fonts.add(new FontFace('Big Shoulders Display', `url("${name}")`, { weight, unicodeRange: file.range }));
    } catch { /* English works without a file */ }
}

async function start() {
    requestAnimationFrame(() => requestAnimationFrame(() => host.first()));
    silence(!host.sound());
    host.onSound((on) => silence(!on));
    host.onPause(() => { hold(true); hush(true); keep(); });
    host.onResume(() => { hold(false); hush(false); });
    await learn();
    for (const node of all('[data-say]')) node.innerHTML = say(node.dataset.say);
    input.placeholder = say('Type any animal');
    list.setAttribute('aria-label', say('Your animals'));
    saved = opened(await host.load(), animals);
    drawExample();
    await Promise.race([document.fonts.load('900 20px "Big Shoulders Display"'), new Promise((resolve) => { setTimeout(resolve, 1500); })]).catch(() => {});
    intro();
    // The first opponent's picture is on its way before anybody presses Play.
    const coming = deal(saved.run || newRun('first'), field);
    if (saved.run) new Image().src = animals.get(coming.slug).i;
    for (const name of matchMedia('(max-width: 760px)').matches ? ['land-800', 'water-800'] : ['land', 'water']) new Image().src = `${name}.webp`;
    requestAnimationFrame(() => requestAnimationFrame(() => host.ready()));
}
start();
