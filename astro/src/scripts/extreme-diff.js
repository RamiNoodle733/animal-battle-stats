import { readGuess } from '../lib/next-guess.mjs';
import { highest, scene } from './ground.js';
import { guestLevel } from '../lib/guest-level.mjs';
// Runs Extreme Diff (components/ExtremeDiff.astro). The rules live in lib/extreme-diff.mjs, the jokes in
// lib/extreme-diff-comments.mjs, and everything that moves in scripts/extreme-diff-show.js.
import engineModule from '../../../js/battle-engine.js';
import pools from '../../../data/extreme-diff-fighters.json';
import facing from '../../../data/art-facing.json';
import { ROUNDS, SECONDS, LABELS, NOBODY, NEVER_OURS, dayNumber, deal, dealExtra, EXTRAS, secretOn, warmUp, canFight, fight, blows, closest, leftOut, totalOf } from '../lib/extreme-diff.mjs';
import { whom, firstExtra } from '../lib/extreme-diff.mjs';
import { WIN_KEEP, has } from '../lib/win-keep.mjs';
import { byHand, collecting } from '../lib/kept-fights.mjs';
import { lookUp, spelledLike } from '../lib/animal-names.mjs';
import { say, tongue, named, heavy } from '../lib/tongue.mjs';
import { saveKey, savedGame, finished, keptRounds, onThisDevice } from '../lib/extreme-diff-day.mjs';
import { EXTRA, packGrades, panicField } from '../../../lib/extreme-pay.mjs';
import { makeShow, drawName, still } from './extreme-diff-show.js';
import { deviceReview, remember } from './extreme-record.js';
import { extraRounds } from './extra-rounds.js';
import { preparePrizes } from './load-effects.js';
import { counts, startId } from '../../../lib/allowance.mjs';
import { toModel } from './fighter.js';
import { learn, translate, chooser } from './tongue.js';
import { arenaOf } from '../lib/barely.mjs';
import { notHere } from './real-animal.js';
import { loadAnimalIndex, searchAnimals, artVars, escapeHtml as esc, freshPage, toast, visitor, gamesSaved, translateDays } from './site.js';
import { measure } from './analytics.js';
import { TAKE } from '../lib/held.mjs';
import { COUNTED } from '../lib/counted.mjs';
import { sfx } from './sfx.js';
import { answerFirst } from './answer-first.js';

const engine = engineModule || globalThis.ABSBattleEngine;
const root = document.querySelector('[data-extreme]');
const $ = (selector) => root.querySelector(selector);
const show = makeShow(root);
const touch = matchMedia('(pointer: coarse)');
const today = dayNumber(Date.now());
const resume = /^#continue-(\d{1,5})(?:-([\w-]+))?$/.exec(location.hash);
const archive = import.meta.env.PUBLIC_ABS_VIP === 'on' && /^#past(\d*)$/.exec(location.hash);
let made, wanted, sets; // Themed rounds and warm-ups only come from a link.
const direct = location.hash === '#guess';
// The browser can offer installation before the score code has loaded, or after it has drawn.
const home = location.pathname === '/extreme-diff' && !direct && /Android/i.test(navigator.userAgent) ? {} : null;
if (home) {
    window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        home.event = event;
        home.refresh?.();
    });
}
// /extreme-diff#play: Play was tapped on another page already, so today's round opens at once.
const go = location.hash === '#play';
// /extreme-diff#winner: straight to the animal last week's winner picked, also before today's round.
const honor = location.hash === '#winner';
const more = (honor || location.hash === '#more');
const sent = /^#seven\/(\d{1,5})(?:\/([a-z0-9-]+))?$/.exec(location.hash);
// /extreme-diff#take-ostrich: the round with the fight that wins them its name (scripts/take-it.js).
const take = TAKE && /^#take-([a-z0-9-]{1,80})$/.exec(location.hash);
let startedExtra = false;
const newDay = () => dayNumber(Date.now()) !== today;
// From day 3 (Dec 23, 6 PM Central) the weights show while you pick. By day, so no day's scores mix both ways.
const weighed = today >= 2;
root.classList.toggle('weighed', weighed);
// The page's own "Try again" is only for when this script never comes (ExtremeDiff.astro).
Object.assign($('[data-play]'), { onclick: null, disabled: true }).dataset.awake = 'yes';

// Cutouts that look left (checked by eye); the rest look right or straight ahead.
const facesLeft = new Set(facing.left);

const input = $('[data-input]');
const panic = $('[data-panic]');
const tip = $('[data-panic-tip]');
const picked = 'abs-xd-picked';
function rememberPick() {
    tip.hidden = true;
    try { localStorage.setItem(picked, '1'); } catch { /* this page only */ }
}
// Older saves can have an empty warm-up or seven timeouts. Neither sent an animal.
tip.hidden = false;
try {
    if (localStorage.getItem(picked)) tip.hidden = true;
    else if (Object.keys(localStorage).some(key => /^abs-extreme-diff-\d+$/.test(key) && savedGame(key.split('-').pop())?.picks.some(Boolean))
        || keptRounds().top || keptRounds().wait.length) rememberPick();
} catch { /* storage is blocked */ }
window.addEventListener('storage', event => { if (event.key === picked && event.newValue) tip.hidden = true; });
for (const name of ['xd_send', 'xd_panic']) COUNTED.add(name);
const list = $('[data-list]');
let roster = [];
let search = null; // another language's own search (lib/tongue-finder.mjs)
let animals = new Map();
const models = { land: new Map(), water: new Map() };
let game = null; // { day, practice, rounds, picks, startedAt, results, said, crowd, warm }
let matches = [];
let active = 0;
let ticking = 0;
// The animals won so far. They come after the page: until then, and without a signal, the empty row and the old finish stay.
let keeps = null;
function drawKeeps() {
    if (root.dataset.phase === 'intro') keeps.intro(game, wanted);
    if (!game) return;
    if (root.dataset.phase === 'pick') keeps.start(game);
    if (root.dataset.phase === 'over') {
        if (!game.before) finish.showKeeps($, game, animals, keeps, today);
        drawAgain();
    }
}
const loadingKeeps = WIN_KEEP && import('./extreme-keeps.js').then(({ makeKeeps }) => {
    keeps = makeKeeps(root, today, drawKeeps);
    drawKeeps();
}).catch(() => {});

/* ---------------------------------------------------------------- saving */

// The game kept for this day is further on than this page, or went another way.
const passed = (kept) => Boolean(kept) && (kept.picks.length > game.picks.length ||
    kept.picks.some((slug, index) => slug !== game.picks[index] || WIN_KEEP && byHand(kept, index) !== byHand(game, index)));
function save() {
    if (game.practice) return;
    const done = game.picks.length === ROUNDS;
    // Another tab may be further on, and the first pick of a fight and the first finish are the ones that count.
    const kept = savedGame(game.day);
    if (finished(kept) || passed(kept)) return;
    // A fight that another tab opened first runs on that clock.
    if (kept?.startedAt && kept.picks.length === game.picks.length) game.startedAt = Math.min(kept.startedAt, game.startedAt || kept.startedAt);
    try {
        localStorage.setItem(saveKey(game.day), JSON.stringify({ picks: game.picks, ...panicField(game.z), startedAt: game.startedAt, ...(done && { score: totalOf(game.results) }) }));
        localStorage.removeItem(saveKey(game.day - 61));
    } catch { /* private browsing: the game still plays, it just isn't kept */ }
}
const finishedOn = (day) => finished(savedGame(day));
// A finished game on this device, fought again. The one on screen counts even when nothing can be kept.
function scored(day) {
    const played = game?.day === day && !game.practice && game.picks.length === ROUNDS ? game : savedGame(day);
    const picks = finished(played) ? played.picks.slice(0, ROUNDS) : null;
    const rounds = deal(day, pools);
    if (!picks || picks.some((slug, index) => slug !== null && !models[rounds[index].arena].has(slug))) return null;
    const results = picks.map((slug, index) => resultFor(slug, rounds[index]));
    return { day, picks, ...panicField(played.z), score: totalOf(results), grades: results.map((result) => result.grade) };
}
function pastScores() {
    const scores = [];
    for (let day = today; day >= 0 && day > today - 60; day -= 1) {
        const saved = savedGame(day);
        if (finished(saved) && Number.isFinite(saved.score)) scores.push(saved.score);
    }
    return scores;
}

/* ---------------------------------------------------------------- small helpers */

const labelOf = (grade) => say(LABELS[grade]);
const resultFor = (slug, round) => (slug ? fight(engine, models[round.arena].get(slug), models[round.arena].get(round.slug), round.arena) : NOBODY);
// (with a side, it looks at the one across from it)
const thumb = (animal, width, height, side) => `<img src="${animal.i}" width="${width}" height="${height}" alt=""${side && facesLeft.has(animal.s) === (side === 'you') ? ' class="turned"' : ''}>`;

// A pause the player can cut short by tapping the arena.
let skip = false;
let hurry = null;
const wait = (ms) => new Promise((resolve) => {
    if (skip || still) return resolve();
    const timer = setTimeout(done, ms);
    function done() { clearTimeout(timer); hurry = null; resolve(); }
    hurry = done;
});

function setFighter(side, animal, { maybe = false } = {}) {
    const node = show.sides[side];
    const img = node.querySelector('[data-art]');
    node.classList.toggle('maybe', maybe);
    const ask = node.querySelector('.xd-ask');
    if (ask) ask.hidden = Boolean(animal);
    img.hidden = !animal;
    if (animal) {
        if (img.dataset.slug !== animal.s) {
            img.dataset.slug = animal.s;
            // The last animal goes at once, and the small picture stands in until the big one is here.
            img.removeAttribute('src');
            const big = new Image();
            big.src = animal.m;
            if (big.complete) img.src = animal.m;
            else {
                img.src = animal.i;
                big.onload = () => { if (img.dataset.slug === animal.s) img.src = animal.m; };
            }
        }
        img.style.cssText = artVars(animal);
        node.querySelector('.xd-body').classList.toggle('mirror', facesLeft.has(animal.s) === (side === 'you'));
    }
    drawName($(`[data-tag="${side}"]`), animal, say('Your animal'), heavy);
}

// The heavier animal stands taller, softened so a meerkat facing an elephant can still be seen.
function setSizes(mine, theirs) {
    const top = Math.max(mine?.w || 0, theirs.w);
    const size = (animal) => Math.max(0.46, Math.min(1, (animal.w / top) ** 0.14));
    show.sides.you.style.setProperty('--s', mine ? size(mine).toFixed(3) : 1);
    show.sides.them.style.setProperty('--s', size(theirs).toFixed(3));
}

function drawScore() {
    [...$('[data-pips]').children].forEach((pip, index) => {
        const result = game.results[index];
        pip.className = result ? `g-${result.grade}` : index === game.results.length ? 'now' : '';
        pip.setAttribute('aria-label', result ? say(result.points === 1 ? 'Fight {n}: {label}, 1 point' : 'Fight {n}: {label}, {points} points',
            { n: index + 1, label: labelOf(result.grade), points: result.points }) : say('Fight {n}', { n: index + 1 }));
    });
    const warm = warming();
    $('[data-warm]').hidden = !warm;
    for (const node of root.querySelectorAll('.xd-pips, .xd-score')) node.hidden = warm;
    const total = totalOf(game.results);
    const chase = game.practice ? null : rivals?.chase(total, league?.scores());
    $('[data-score]').textContent = total;
    // The number has its own element, so only show the unit beside it.
    $('[data-chase]').textContent = chase || (total === 1 ? say('1 point').slice(1).trim() : say('points'));
    $('[data-chase]').classList.toggle('chase', Boolean(chase));
}

let ending;
function screen(name, phase = name) {
    ending?.stop();
    ending = null;
    if ((name === 'over') !== (root.dataset.phase === 'over')) {
        finish.placeReminder($, name === 'over' && !newDay() && !game.take && game, extras);
    }
    for (const node of root.querySelectorAll('[data-screen]')) node.hidden = node.dataset.screen !== name;
    root.dataset.phase = phase;
    opponent?.screen(name === 'over' && !game.practice && game.day === today);
}
const toTop = () => {
    window.scrollTo({ top: 0 });
    document.querySelector('.screen')?.scrollTo({ top: 0 });
};

/* ---------------------------------------------------------------- picking */

function drawGround() {
    if (root.dataset.arena === 'land' && !game.warm && !game.themed) {
        const slug = window.ABS_USER?.economy?.place ?? (!window.ABS_USER && highest(guestLevel().level)?.slug);
        scene($('.xd-land'), slug, matchMedia('(max-width: 760px)').matches ? 800 : 1600);
    } else scene($('.xd-land'), null);
}

function startRound() {
    prepareFinish().catch(() => { loadingFinish = null; });
    const at = game.picks.length;
    if (at === ROUNDS - 1) preparePrizes(true);
    const round = game.rounds[at];
    const them = animals.get(round.slug);
    const wet = round.arena === 'water';
    const fresh = !game.startedAt;
    const waits = Boolean(game.warm) && !at; // a warm-up opens by itself, so its clock starts with the first letter
    if (fresh && !waits) game.startedAt = Date.now();
    save();
    skip = false;
    root.dataset.arena = round.arena;
    drawGround();
    keeps?.start(game);
    screen('game', 'pick');
    $('[data-verdict]').hidden = true;
    $('[data-chat]').hidden = true;
    $('[data-pick]').hidden = false;
    if (!tip.hidden) tip.textContent = say('PANIC! sends a random animal.');
    $('[data-ask]').innerHTML = say(wet ? 'Who <b>barely</b> beats {them} underwater?' : 'Who <b>barely</b> beats {them}?', { them: esc(tongue() === 'en' ? whom(round, them) : round.say || them.n) });
    if (!at && game.picker && !game.sent) finish.credit($('[data-ask]'), game.picker);
    show.reset();
    setFighter('you', null);
    setFighter('them', them);
    setSizes(null, them);
    show.health('you', 100);
    show.health('them', 100);
    drawScore();
    $('[data-soon]').textContent = '';
    input.value = '';
    input.disabled = false;
    suggest();
    toTop();
    if (!waits || !touch.matches) input.focus({ preventScroll: true }); // no phone opens its keyboard without a tap
    show.enter('them');
    const greet = () => { if (root.dataset.phase === 'pick' && game.picks.length === at) show.speak(talk.taunt('start', { them, wet, final: at === ROUNDS - 1 })); };
    prepareTalk().then(seats).catch(() => {});
    if (fresh) setTimeout(() => prepareTalk().then(greet).catch(() => {}), 520);
    // The next opponent's picture is ready before its fight starts.
    const next = game.rounds[at + 1];
    if (next) for (const size of ['i', 'm']) new Image().src = animals.get(next.slug)[size];
    clearInterval(ticking);
    ticking = setInterval(tick, 200);
    lastSecond = null;
    tick();
}

let lastSecond = null;
function tick() {
    const left = game.startedAt ? Math.max(0, SECONDS - (Date.now() - game.startedAt) / 1000) : SECONDS;
    const seconds = Math.ceil(left);
    const clock = $('[data-clock]');
    clock.style.setProperty('--left', (left / SECONDS).toFixed(3));
    clock.classList.toggle('low', seconds <= 5);
    if (seconds !== lastSecond) {
        clock.querySelector('b').textContent = seconds;
        if (lastSecond !== null) {
            if (seconds === 10) {
                $('[data-soon]').textContent = say('10 seconds left');
                if (talk) show.speak(talk.taunt('late', { them: animals.get(game.rounds[game.picks.length].slug) }));
            }
            if (seconds <= 5 && seconds > 0) sfx.countdown();
        }
        lastSecond = seconds;
    }
    // Time's up: an animal already picked out in the list still gets to fight.
    if (left <= 0) send(input.value.trim().length > 1 && matches[active] && !blocked(matches[active]) ? matches[active].s : null);
}

// Why an animal can't enter this fight, or nothing when it can.
function blocked(animal) {
    const round = game.rounds[game.picks.length];
    if (animal.s === round.slug) return say('That’s who you’re fighting');
    if (game.picks.includes(animal.s)) return say('Already fought today');
    if (!canFight(animal, round.arena)) return say(round.arena === 'water' ? 'Can’t fight underwater' : 'Can’t fight on land');
    return '';
}

function suggest() {
    const query = input.value.trim();
    if (query && !game.startedAt) game.startedAt = Date.now();
    let { found, word, sure } = !query ? { found: [], word: '', sure: null } : search ? search(query) : lookUp(roster, query, searchAnimals);
    const joke = query && !found.length ? talk?.notAnAnimal(query) : null;
    if (query && !found.length && !joke && !search) found = spelledLike(roster, query);
    showMatches(found, word, sure, query ? joke || ''
        : game.picks.length ? say('Any animal you haven’t used today.') : say(weighed ? 'Too strong scores almost nothing. Too weak gets cooked. Weight is a good clue.' : 'Too strong scores almost nothing. Too weak gets cooked.'));
    if (query && !matches.length && !joke) {
        let current = matches;
        const still = () => root.dataset.phase === 'pick' && matches === current && input.value.trim() === query;
        notHere(query, roster, still).then(({ found: near = [], hint }) => {
            if (!still()) return;
            showMatches(near, word, null, hint);
            current = matches;
        });
    }
}

function showMatches(found, word, sure, message) {
    // Animals that can enter come first, then the one with that name ("killer whale" is the Orca), then whole words: "bear"
    // means a Polar Bear before a Bearded Vulture.
    const rank = (animal) => (blocked(animal) ? 4 : 0) + (animal === sure ? 0 : animal.n.toLowerCase().split(/[\s-]+/).includes(word) ? 1 : 2);
    matches = found.sort((a, b) => rank(a) - rank(b)).slice(0, 6);
    active = 0;
    list.innerHTML = matches.map((animal, index) => {
        const why = blocked(animal);
        const note = why || (weighed ? heavy(animal.w) : '');
        return `<li role="option" id="xd-option-${index}" data-slug="${animal.s}" aria-selected="false"${why ? ' aria-disabled="true"' : ''}>${thumb(animal, 46, 40)}<span>${esc(animal.n)}${note ? `<small>${note}</small>` : ''}</span></li>`;
    }).join('');
    input.setAttribute('aria-expanded', String(matches.length > 0));
    $('[data-hint]').textContent = message;
    highlight();
}

function highlight() {
    [...list.children].forEach((item, index) => item.setAttribute('aria-selected', String(index === active)));
    const animal = matches[active];
    if (animal) input.setAttribute('aria-activedescendant', `xd-option-${active}`);
    else input.removeAttribute('aria-activedescendant');
    const them = animals.get(game.rounds[game.picks.length].slug);
    const ready = animal && !blocked(animal) ? animal : null;
    panic.classList.toggle('btn-gold', Boolean(ready));
    panic.classList.toggle('btn-danger', !ready);
    panic.textContent = ready ? say('Send') : say('Panic!');
    panic.title = ready ? panic.textContent + ' ' + ready.n : say('Send in a random animal');
    panic.setAttribute('aria-label', ready ? panic.title : panic.textContent);
    tip.style.visibility = ready ? 'hidden' : '';
    setFighter('you', ready, { maybe: Boolean(ready) });
    setSizes(ready, them);
}

function refuse(item) {
    sfx.error();
    item?.animate?.([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 200 });
}

function choose(slug, item, automatic = false) {
    const animal = animals.get(slug);
    if (!animal || root.dataset.phase !== 'pick') return;
    if (blocked(animal)) return refuse(item);
    // A page that was held up hears of a tap long after the time ran out. Up to a second late still counts.
    if (game.startedAt && Date.now() - game.startedAt > (SECONDS + 1) * 1000) return tick();
    send(slug, automatic);
}

/* ---------------------------------------------------------------- the fight */

// Someone in the stands types into the chat. Nobody watches their own fight.
let shouted = [];
let lastSeat = null;
const FACES = { hit: ['😱', '😬', '👀', '🔥'], hush: ['😨', '👀'], end: ['🔥', '🔥', '😱', '👏', '❤️'], stomp: ['💀', '😭', '🥱'], none: ['🦗', '👀'] };
function crowd(beat, count = 1) {
    const round = game.rounds[game.results.length - 1];
    const fighting = [round.slug, game.picks.at(-1)];
    if (FACES[beat]) show.react(FACES[beat], beat === 'end' ? 9 : beat === 'stomp' ? 6 : 3);
    if (!talk) return;
    const watching = seats().filter((slug) => !fighting.includes(slug));
    for (let i = 0; i < count; i += 1) {
        const open = watching.filter((slug) => slug !== lastSeat);
        lastSeat = open[Math.floor(Math.random() * open.length)];
        const animal = animals.get(lastSeat);
        let text = talk.shout(beat);
        for (let tries = 0; shouted.includes(text) && tries < 6; tries += 1) text = talk.shout(beat);
        shouted.push(text);
        setTimeout(() => { if (root.dataset.phase === 'fight') show.post({ img: animal.i, name: animal.n, text }); }, still ? 0 : i * 170);
    }
}

async function brawl(result, words, yours) {
    const steps = blows(result, words);
    const tight = result.hp <= 15;
    const rout = result.hp > 70;
    const winner = result.end === 'loss' ? 'them' : 'you';
    const loser = show.other(winner);
    let now = { you: 100, them: 100 };
    sfx.whoosh();
    show.enter('you');
    crowd('start');
    await wait(rout ? 520 : 460);
    for (const [index, after] of steps.entries()) {
        const last = index === steps.length - 1;
        if (last && tight) {
            // Everything goes quiet before the hit that settles it.
            show.hush(true);
            crowd('hush');
            for (let beat = 0; beat < 2; beat += 1) {
                if (!skip) sfx.heartbeat();
                await wait(560);
            }
        }
        if (rout) show.charge(winner, { jump: winner === 'them' });
        else { show.lunge('you'); show.lunge('them'); }
        await wait(rout && winner === 'them' ? 440 : 325);
        if (!skip) {
            if (last) sfx.crit(); else sfx.hit();
            if (last && tight) show.freeze();
            show.impact(last ? 1.5 : 0.8, rout ? (winner === 'you' ? 68 : 32) : 50);
            if (last && yours && !still) {
                show.sides.you.querySelector('[data-art]').animate([
                    { filter: 'none' }, { filter: 'brightness(1.8) sepia(1) saturate(4)', offset: .3 }, { filter: 'none' }
                ], { duration: 620 });
            }
            for (const side of ['you', 'them']) if (now[side] > after[side]) show.damage(side, now[side] - after[side]);
        }
        show.health('you', after.you);
        show.health('them', after.them);
        now = after;
        if (last) break;
        crowd('hit', tight ? 2 : 1);
        await wait(tight ? 330 : 360);
    }
    show.hush(false);
    if (result.end === 'draw') {
        show.finish('you', 'fall');
        show.finish('them', 'fall');
        show.emoji('you', '💫', { rise: 30, y: 6 });
        show.emoji('them', '💫', { rise: 30, y: 6 });
    } else {
        show.finish(loser, rout ? (winner === 'you' ? 'launch' : 'flat') : 'fall');
        show.won(winner, { tired: tight });
        if (rout && winner === 'you') sfx.fling();
        if (rout) setTimeout(() => show.emoji(winner, '🥱', { rise: 46, duration: 1900, y: -16 }), still ? 0 : 650);
        if (winner === 'them') setTimeout(() => show.emoji('you', '🍳', { rise: 130, sway: 14, duration: 2200, size: 2.8 }), 420);
    }
    sfx.ko();
    crowd(rout ? 'stomp' : 'end', rout ? 2 : 3);
    await wait(rout ? 620 : 380);
}

let sending = false;
async function send(slug, automatic = false) {
    if (sending || root.dataset.phase !== 'pick') return;
    sending = true;
    clearInterval(ticking);
    const at = game.picks.length;
    // Let this fight play out, but only the tab that made the first pick can earn it.
    const behind = !game.practice && passed(savedGame(game.day));
    const kind = game.sent || game.warm ? 'sent' : game.past ? 'past' : game.themed ? 'theme' : game.practice ? 'extra' : 'daily';
    if (slug && !game.answered && counts(kind)) {
        // Two devices can draw the same seven. Only a retry of this attempt shares its slot.
        game.start ??= startId(kind, game.day);
        const result = await extras.start(game.start, slug, game.animal);
        if (result?.stale) return freshPage();
        if (!result?.accepted) {
            sending = false;
            if (!result) {
                toast(say('Could not save this answer. Try again.'));
                game.startedAt = null;
                return startRound();
            }
            return blockedRound(game.day, game.themed);
        }
        if (kind === 'extra') startedExtra = true;
        game.answered = true;
        game.pays = result.position <= EXTRA.most;
    }
    const round = game.rounds[at];
    const mine = slug ? animals.get(slug) : null;
    const them = animals.get(round.slug);
    const words = `${game.day}:${at}:${slug}:${round.slug}`;
    const result = resultFor(slug, round);
    const missed = closest(engine, models[round.arena], round.slug, round.arena, [...game.picks, slug].filter(Boolean));
    if (!at) measure(game.warm ? 'warmup_play' : 'puzzle_start', { mode: mode() });
    if (game.warm && !savedGame(today)) try { localStorage.setItem(saveKey(today), JSON.stringify({ picks: [], startedAt: null })); } catch { /* storage is blocked */ }
    // Saved before the show, so closing the page mid-fight can't undo a pick.
    if (automatic && collecting(game)) game.z = (game.z || 0) | (1 << at);
    game.picks.push(slug);
    if (slug && !tip.hidden) rememberPick();
    game.results.push(result);
    game.startedAt = null;
    save();
    const yours = !behind && keeps?.award(game, at);
    if (!behind && game.picks.length === ROUNDS && (game.practice || !passed(savedGame(game.day)))) remember(game, game.animal ? today : dayNumber(Date.now()));
    root.dataset.phase = 'fight';
    input.blur();
    input.disabled = true;
    root.classList.remove('typing');
    shouted = [];
    $('[data-pick]').hidden = true;
    $('[data-chat]').hidden = false;
    show.speak('');
    toTop();
    setFighter('you', mine);
    setSizes(mine, them);
    if (mine) await brawl(result, words, yours);
    else {
        crowd('none', 3);
        sfx.lose();
        show.finish('you', 'fall');
        show.emoji('them', '🥱', { rise: 46, duration: 1900, y: -16 });
        await wait(900);
    }
    show.stamp(labelOf(result.grade), result.grade, yours && say(`IT'S YOURS`));
    if (result.grade === 'extreme') {
        show.goal(true);
        sfx.win();
        sfx.roar();
        show.confetti(70);
        show.cameras(26);
    } else if (result.end === 'win') sfx.impact();
    else sfx.lose();
    verdict(result, { mine, them, missed, words, wet: round.arena === 'water', first: yours === 'first' });
    sending = false;
}

function headline(result, mine, them) {
    if (result.end === 'none') return say('You ran out of time');
    if (result.end === 'draw') return say('Both hit the floor. Nobody wins');
    if (result.end === 'loss') return say('{animal} won with {n} HP left', { animal: esc(them.n), n: result.hp });
    let row = 0;
    while (row < game.results.length && game.results[game.results.length - 1 - row].grade === 'extreme') row += 1;
    const won = { animal: esc(mine.n), row };
    if (result.hp === 1) return row > 1 ? say('{animal} won. Perfect. <em>{row} in a row</em>', won) : say('{animal} won. Perfect', won);
    return row > 1 ? say('{animal} won. <em>{row} in a row</em>', won) : say('{animal} won', won);
}

const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5C6.3 16.5 2.6 13 2.6 8.9 2.6 6 4.8 4 7.4 4c1.9 0 3.6 1 4.6 2.6C13 5 14.7 4 16.6 4c2.6 0 4.8 2 4.8 4.9 0 4.1-3.7 7.6-9.4 11.6z"/></svg>';
function commentRow({ slug, name = null, text, hp = null }) {
    const animal = animals.get(slug);
    return `<li>${thumb(animal, 40, 40)}<p><b>${esc(name || animal.n)}${hp === null ? '' : `<i${hp ? '' : ' class="out"'}>${hp} HP</i>`}</b><span>${esc(text)}</span></p><button type="button" data-like aria-pressed="false" aria-label="${say('Like this comment')}">${HEART}</button></li>`;
}

function verdict(result, { mine, them, missed, words, wet, first }) {
    root.dataset.phase = 'verdict';
    drawScore();
    $('[data-chat]').hidden = true;
    const panel = $('[data-verdict]');
    panel.hidden = false;
    panel.className = `xd-verdict g-${result.grade}`;
    const math = $('[data-fight-math]');
    const rare = result.grade === 'extreme' && ownDaily() ? world?.rareAt(game.results.length - 1) : null;
    if (first) math.textContent = say('{n} HP left', { n: result.hp }) + ' · ' + say('finish the round to keep it');
    else if (rare === 0 || (rare > 0 && rare <= 40)) {
        const note = document.createElement('b');
        note.textContent = rare === 0 ? say('nobody had it so far') : say('only {n}% got this one', { n: rare });
        math.replaceChildren(say('{n} HP left', { n: result.hp }) + ' · ', note);
    } else math.textContent = result.end !== 'win' ? say('No win = 0 points')
        : result.hp === 1 ? say('1 HP left = 100 points')
        : result.points === 1 ? say('{hp} HP left · 100 − {hp} = 1 pt', { hp: result.hp })
        : say('{hp} HP left · 100 − {hp} = {n} pts', { hp: result.hp, n: result.points });
    if (keeps && collecting(game) && result.grade === 'extreme' && !byHand(game, game.picks.length - 1) &&
        !has(keeps.current(), mine.s)) math.append(' · ' + say(`PANIC! picked it, so it isn't yours yet`));
    // Somebody new hasn't seen what a fight counts yet.
    if (game.take) taking.verdict(game, math);
    $('[data-line]').innerHTML = `<b>${result.points ? `+${result.points}` : 0}${warming() && result.points !== 1 ? ` <small>${say('points')}</small>` : ''}</b><span><span class="visually-hidden">${labelOf(result.grade)}. </span>${headline(result, mine, them)}</span>`;
    if (mine && result.points && !game.warm) {
        const played = game;
        prepareReview().then(review => {
            if (game === played && game.results.at(-1) === result && root.dataset.phase === 'verdict') {
                if (review?.verdict($('[data-line] > span'), mine.s, them.s, wet ? 'water' : 'land', game.picks.slice(0, -1)))
                    $('[data-missed-title]').textContent = say('Next best:');
            }
        }).catch(() => {}); // A failed optional download never changes the Next fight button.
    }
    const chat = () => { if (game.results.at(-1) === result) $('[data-comments]').innerHTML = talk.comments({ words, result, mine, them, wet, said: game.said }).map(commentRow).join(''); };
    $('[data-comments]').innerHTML = '';
    if (talk) chat(); else prepareTalk().then(chat).catch(() => {});
    const beaten = result.end === 'win' && (!missed.length || result.hp <= missed[0].hp);
    const closer = leftOut(engine, models[wet ? 'water' : 'land'], them.s, wet ? 'water' : 'land', beaten ? result.hp : missed[0]?.hp);
    $('[data-missed-title]').textContent = say(closer ? 'These barely win:' : beaten ? 'Nobody gets closer. Next best:' : 'Closest wins you missed:');
    $('[data-missed]').innerHTML = missed.map(({ slug, hp, grade }) => {
        const animal = animals.get(slug);
        return `<li class="g-${grade}">${thumb(animal, 44, 40)}<span>${esc(animal.n)}<small>${hp} HP</small></span></li>`;
    }).join('');
    const next = $('[data-next]');
    const kept = savedGame(today)?.picks.length;
    next.textContent = warming() ? (kept ? say('Keep going: fight {n}', { n: kept + 1 }) : say('Play today’s 7 fights')) : say(game.picks.length === ROUNDS ? 'See your score' : 'Next fight');
    next.focus({ preventScroll: true });
}

/* ---------------------------------------------------------------- the score */

// Seven more, and what they pay as long as they do.
const seed = () => Math.floor(Math.random() * EXTRAS);
let nextSeed = seed();
const backTo = (day, themed) => '/extreme-diff#' + (game?.take?.open ? 'take-' + game.take.slug : 'continue-' + day + (themed ? '-' + made.key : ''));
function blockedRound(day, themed) {
    clearInterval(ticking);
    screen('limit');
    extras.draw(false, backTo(day, themed), true);
    toTop();
}
const offerToday = () => (game.themed || ((game.sent || game.take) && account?.game?.day !== today && account?.last !== today)) && !finishedOn(today);
const freshSeed = seed => extras.fresh(seed) && !deviceReview('E' + today + '-' + seed);
function afterDaily() {
    return keeps && root.dataset.phase === 'over' && !game.themed && !game.start && ownDaily() && game.picks.length === ROUNDS
        && !resume && !sent && !archive && !more && !made && !direct && !rivals?.extra
        && location.pathname === '/extreme-diff' && (!location.hash || location.hash === '#play')
        && !new URLSearchParams(location.search).has('beat')
        && !game.nextGoal && finishedOn(today);
}
function drawAgain() {
    if (root.dataset.phase !== 'over') return;
    game.nextGoal = keeps && !game.practice && !newDay() && !extras.blocked() && finish.firstGoal(engine, models.land, today, pools, keeps.current());
    game.chance = afterDaily() && !finish.weeklyFight(today, pools.land)
        ? finish.lastChance(engine, models, today, pools, keeps.current(), nextSeed, freshSeed, game.chance) : null;
    finish.drawAgain($, game, offerToday(), extras, backTo(nextSeed, false), pay);
    if (keeps) $('[data-gold]').hidden = !game.gold || newDay() || $('[data-again]').hidden;
}
function over({ replay = false } = {}) {
    if (!finish) {
        const waiting = game;
        return prepareFinish().then(() => { if (game === waiting) over({ replay }); }).catch(retry);
    }
    clearInterval(ticking);
    const held = root.contains(document.activeElement); // on a button of the screen that closes now
    screen('over');
    toTop();
    root.dataset.arena = 'land';
    $('[data-dare-won]')?.remove();
    $('[data-take-back]')?.remove();
    const score = totalOf(game.results);
    const rank = finish.showRank($, game.results);
    $('[data-kind]').textContent = import.meta.env.PUBLIC_ABS_VIP === 'on' && game.past ? say('Day {n}, practice', { n: game.day + 1 }) : game.themed && made.line ? `${made.line}. ${say('Not counted')}` : game.practice ? finish.extraLine(score, account) : say('Day {n}', { n: game.day + 1 });
    finish.showRoundRecord($('[data-round-record]'), game, today);
    if (import.meta.env.PUBLIC_ABS_VIP === 'on') {
        const box = $('[data-round-review]');
        const completed = game;
        box.hidden = true;
        box.replaceChildren();
        if (!game.sent && !game.warm && !game.past && !game.themed) {
            prepareReview().then(review => {
                if (completed === game && root.dataset.phase === 'over') review?.finish(box, completed, today, animals, thumb);
            }).catch(() => {});
        }
    }
    $('[data-pinned]').style.setProperty('--said', `"${say('Pinned')}"`);
    $('[data-pinned]').innerHTML = commentRow(talk.pinned(rank, game.results));
    finish.showRecap($, game, score, animals, thumb, labelOf);
    if (keeps) finish.showKeeps($, game, animals, keeps, today);
    finish.drawThree();
    ending = finish.roundEnd(root, score, replay || still);
    const completed = game;
    const daily = ownDaily();
    world.over(game.practice ? null : { day: game.day, picks: game.picks }, ending).then(crowd => {
        if (crowd && daily && game === completed && root.dataset.phase === 'over' && !newDay()) finish.showCrowd($, game, animals, crowd);
    });
    league.over(!game.practice);
    rivals.over(game.practice ? null : { score, grades: packGrades(game.results.map(({ grade }) => grade)) }, replay, game.sent ? score : null);
    if (game.sent) { if (!replay) rivals.finishDare(game.picks); }
    else if (!game.practice) rivals.finishDare(game.picks, game.day);
    $('[data-status]').textContent = '';
    $('[data-copy]').hidden = true;
    $('.xd-result').classList.toggle('extra', game.practice);
    $('[data-yesterday]').hidden = today < 1;
    drawRecord();
    nextSeed = seed();
    drawAgain();
    if (game.take) taking.over(game, drawAgain);
    if (TAKE) finish.recentLoss(game).then(async lost => {
        if (!animals.has(lost?.slug)) return;
        await prepareTake();
        // "Look for the Ostrich again" already says it.
        if (game !== completed || root.dataset.phase !== 'over' || extras.blocked() || (game.take?.slug === lost.slug && !offerToday())) return;
        taking.lost(lost, openTake);
    }).catch(() => { /* the score stands without it */ });
    if (game.past && import.meta.env.PUBLIC_ABS_VIP === 'on') {
        const { day, picks } = game;
        import('./past-days.js').then(({ savePast }) => savePast(day, picks, score));
    }
    if (game.sent || game.themed || game.past) pay.hide();
    else if (game.practice) pay.extra({ round: game.day, picks: game.picks, ...panicField(game.z), score, start: game.start, pays: game.pays, animal: game.animal }, ending);
    else pay.show(ending);
    finish.afterRound($('[data-pay]'));
    if (!replay || held) $('[data-title]').focus({ preventScroll: true });
}

// The streak and the scores so far: this device's own, or the account's once it is known.
let account = null;
const dayRun = () => account || onThisDevice(today);
function drawRecord() {
    translateDays(say);
    const scores = pastScores();
    const { played, top, average } = account?.played ? account : { played: scores.length, top: Math.max(...scores), average: Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length) };
    $('[data-stats]').innerHTML = played < 2 ? '' : [[say('Best'), top], [say('Average'), average], [say('Days played'), played]]
        .map(([label, value]) => `<li><b>${value}</b>${label}</li>`).join('');
    const { streak: run, saving, ended, counted, played: here } = dayRun();
    const current = $('[data-day-run]');
    if (current) current.hidden = !run || wanted || (account ? counted : here);
    const day = today + 1;
    $('[data-day]').textContent = wanted ? made.line
        : (account ? counted : here) && run ? say('{n} days in a row', { n: run })
        : saving ? say('Day {day}: play now and your shield saves your {n}-day streak', { day, n: run })
        : run ? say('Day {day}: play today for a {n}-day streak', { day, n: run + 1 })
        : ended ? say('Day {day}: your {n}-day streak ended. Start a new one', { day, n: ended })
        : say('Day {day}: {n} fights, {seconds} seconds each', { day, n: ROUNDS, seconds: SECONDS });
    $('[data-day]').classList.toggle('xd-run', run > 0 && !wanted);
    countdown();
}
function countdown() {
    opponent?.countdown();
    const node = $('[data-countdown]');
    const run = dayRun();
    const counted = account ? (run.counted ?? Boolean(run.game)) : run.played;
    if (root.dataset.phase !== 'guess') remind?.(((counted && finishedOn(today)) || Boolean(root.dataset.resume)) && !newDay());
    if (!extras.atDoors()) finish?.drawCountdown(node, newDay(), counted && finishedOn(today) ? run.streak : 0, run.streak, today);
}

/* ---------------------------------------------------------------- starting */

function begin(day, practice, themed = false, past = false, animal) {
    taking?.clear();
    const saved = practice ? null : savedGame(day);
    const ordinary = practice && !past ? dealExtra(day, pools, animal) : deal(day, pools);
    const rounds = themed ? sets.dealSet(made, day, { secret: secretOn(today, pools), ordinary }) : ordinary;
    // A saved pick from an older version of the game that can't fight any more ends the saved run there.
    const kept = Array.isArray(saved?.picks) ? saved.picks.slice(0, ROUNDS) : [];
    const bad = kept.findIndex((slug, index) => slug !== null && !models[rounds[index].arena].has(slug));
    const picks = bad < 0 ? kept : kept.slice(0, bad);
    if (bad >= 0) try { localStorage.removeItem(saveKey(day)); } catch { /* storage is blocked, so nothing is saved */ }
    const startedAt = picks.length < ROUNDS && Number(saved?.startedAt) > 0 ? Math.min(Number(saved.startedAt), Date.now()) : null;
    game = { day, practice, themed, past, animal, rounds, picks, ...panicField(saved?.z & ((1 << picks.length) - 1)), startedAt, results: picks.map((slug, index) => resultFor(slug, rounds[index])), said: new Set(), crowd: null };
}
// A dozen animals take their seats, and their faces load before anyone needs them.
function seats() {
    if (!game.crowd) {
        game.crowd = Object.keys(talk.REGULARS).filter((slug) => animals.has(slug)).sort(() => Math.random() - 0.5).slice(0, 14);
        for (const slug of game.crowd) new Image().src = animals.get(slug).i;
    }
    return game.crowd;
}

// The way in: how far today's game is, and who is waiting.
function intro() {
    screen('intro');
    root.classList.remove('taking');
    root.classList.toggle('themed', wanted);
    root.classList.toggle('sent', Boolean(game.sent));
    keeps?.intro(game, wanted);
    const played = game.picks.length;
    const back = today > 0 && finishedOn(today - 1);
    $('[data-yesterday-first]').hidden = !back;
    $('[data-meaning]').hidden = back || tongue() !== 'en';
    rivals?.intro(played, game.sent);
    if (league) league.intro();
    else $('[data-league-new]').hidden = false;
    if (!game.sent) prepareWorld().then(() => world.intro()).catch(() => {});
    drawRecord();
    $('[data-play]').disabled = false;
    $('[data-play-text]').textContent = !wanted && (played || game.startedAt) ? say('Keep going: fight {n}', { n: played + 1 }) : say('Play');
    clearInterval(ticking);
    if (game.startedAt) ticking = setInterval(running, 500);
    running();
}
// A fight left halfway keeps its clock, so a reload can't buy time.
function running() {
    const note = $('[data-running]');
    const seconds = game.startedAt ? Math.ceil(SECONDS - (Date.now() - game.startedAt) / 1000) : 0;
    note.hidden = !game.startedAt;
    note.textContent = seconds > 0 ? say('Its clock is still running: {n} seconds left', { n: seconds }) : say('Time ran out on fight {n} while you were away', { n: game.picks.length + 1 });
}
function start(guess = false) {
    begin(today, false);
    const done = game.picks.length === ROUNDS && !wanted;
    if (guess && !opponent.pending(animals)) {
        $('[data-guess-play]').textContent = say(done ? 'Play 7 more fights' : 'Play today’s fights');
        screen('guess');
    } else if (done) over({ replay: true });
    else intro();
}
// The game kept for today has changed under this page. An extra round goes on, and a fight is seen through first:
// next() looks again.
function restart() {
    if (!roster.length || game?.practice || root.dataset.phase === 'fight') return;
    const played = !['intro', 'guess'].includes(root.dataset.phase);
    start(root.dataset.phase === 'guess');
    if (played && root.dataset.phase === 'over') toast(say('You already finished today. This is the score that counts.'));
}
const animalNamed = (name) => roster.find(({ n, en = n }) => en === name); // the server knows the English names
// A friend's link, a league or rivals from an earlier visit need this at once, everybody else with the first pick.
let rivals, loadingRivals;
function prepareRivals() {
    loadingRivals ||= import('./extreme-diff-rivals.js').then(async ({ makeRivals }) => {
        rivals = await makeRivals({ root, today, animalNamed, land: pools.land });
        if (game && root.dataset.phase === 'intro') rivals.intro(game.picks.length, game.sent);
    }).catch((error) => { loadingRivals = null; throw error; }); // the next try asks again
    return loadingRivals;
}
// A guest with no league needs only the start button until they tap it.
let league, loadingLeague;
function prepareLeague() {
    loadingLeague ||= import('./extreme-diff-league.js').then(({ makeLeague }) => {
        league = makeLeague({ root, today: () => today, animalNamed, animalOf: slug => animals.get(slug), finished: () => scored(today) });
    }).catch((error) => { loadingLeague = null; throw error; });
    return loadingLeague;
}
$('[data-league-new]').addEventListener('click', () => {
    if (!league) prepareLeague().then(() => league.start()).catch(retry);
});
// Scores are optional on the start screen. Load their table separately from the fights.
let world, loadingWorld;
function prepareWorld() {
    return loadingWorld ||= import('./extreme-diff-world.js').then(({ makeWorld }) => {
        world = makeWorld({ root, today, animalNamed, onNext(number) { nextNumber = number; pay?.next(number); } });
    }).catch(error => { loadingWorld = null; throw error; });
}
const mode = () => (game.themed ? `set-${made.theme}` : game.practice ? 'practice' : rivals?.dared() ? 'friend' : league?.invited() ? 'league' : 'daily');
const ownDaily = () => mode() === 'daily' && game.day === today && !newDay() && !game.sent && !game.warm && !game.past;
// A new visitor can start without downloading the score and guess screens.
// Start fetching them at the first pick, well before the seventh verdict.
let finish, pay, opponent, remind, loadingFinish, nextNumber;
// What everybody says (lib/extreme-diff-comments.mjs) comes with the first pick, in the reader's own language.
let talk, loadingTalk;
function prepareTalk() {
    loadingTalk ||= Promise.all([import('../lib/extreme-diff-comments.mjs'), learned]).then(([lines, reader]) => {
        if (reader) lines.speakAs(reader.jokes);
        talk = lines;
    }).catch((error) => { loadingTalk = null; throw error; });
    return loadingTalk;
}
const extras = extraRounds(root, today, drawAgain, visible => remind?.(visible), () => totalOf(game.results) >= 420, null,
    () => finish.challenge(game, today, made?.theme, world, animals.get(game.rounds[0].slug).i));
let reviews;
function prepareReview() {
    return reviews ||= import('./fight-review.js').then(module => module.forGame(engine, models)).catch(() => {
        reviews = null;
        return null;
    });
}
function prepareFinish() {
    loadingFinish ||= Promise.all([import('./extreme-diff-finish.js'), prepareLeague(), prepareRivals(), prepareTalk(), prepareWorld(), loadingKeeps]).then(([module]) => {
        finish = module;
        const { makePay, makeNext, makeReminder } = module;
        remind = makeReminder({ box: $('[data-remind]'), today, back: finishedOn(today - 1), run: () => dayRun().streak, home });
        pay = makePay({
            resume: extras.back,
            told: extras.told,
            root,
            today,
            scored,
            friendName: rivals.friendName,
            restart,
            onStreak: (extreme) => { account = extreme; if (roster.length) drawRecord(); if (root.dataset.phase === 'over') drawAgain(); },
            onNumber: (number) => world.numbered(number)
        });
        opponent = makeNext({
            root, today, back: finishedOn(today - 1) && !savedGame(today - 1).elsewhere, pay, remind, still,
            showIntro: () => root.dataset.phase === 'guess' ? start() : screen('intro')
        });
        if (nextNumber) pay.next(nextNumber);
        finish.arrangeScore($);
        if (roster.length) opponent.load(roster, search, animals);
    });
    return loadingFinish;
}

$('[data-guess-next]').addEventListener('click', (event) => {
    event.preventDefault();
    if (newDay()) return location.reload();
    clearInterval(ticking);
    start(true);
    toTop();
});
$('[data-guess-play]').addEventListener('click', async () => {
    measure('guess_play');
    history.replaceState(history.state, '', location.pathname + location.search);
    if (newDay()) return location.reload();
    if (finishedOn(today)) await extras.ready;
    if (root.dataset.phase !== 'guess') return;
    if (finishedOn(today) && !extras.blocked()) extra(); else start();
    toTop();
});

// Today's game, from the fight it has got to.
function goOn() {
    start(); // another tab may have played on
    if (game.picks.length >= ROUNDS) return toast(say('You already finished today.')); // the score may still be loading
    sfx.go();
    startRound();
}

function playSent(seed, animal, match) {
    begin(seed, true, false, false, animal);
    if (match?.set && made) {
        game.rounds = sets.dealSet(made, seed, { secret: secretOn(match.day, pools), ordinary: game.rounds });
        game.sentDeal = { day: match.day, set: made.theme };
    } else if (match && match.round === undefined && rivals?.receipt) {
        game.rounds = deal(match.day, pools);
        game.sentDeal = { day: match.day, receipt: rivals.receipt };
    }
    game.sent = true;
    startRound();
}

// The animal somebody wants to carry their name.
let taking;
const prepareTake = async () => {
    const { makeTake } = await import('./take-it.js');
    return taking ||= makeTake({ root, today, engine, models, pools, animals });
};
function showTake(take) {
    // Not today's game: no daily picks or running clock here.
    game = { practice: true, sent: true, picks: [], take };
    intro();
    taking.intro(take, finishedOn(today));
}
async function openTake(slug) {
    history.replaceState(null, '', location.pathname + location.search + '#take-' + slug);
    if (newDay()) return location.reload();
    const before = game;
    const found = await taking.find(slug);
    if (game !== before || root.dataset.phase !== 'over') return; // another round has begun meanwhile
    showTake(found);
    $('[data-play]').focus({ preventScroll: true });
    toTop();
}
async function startTake(take) {
    if (newDay()) return location.reload();
    if (taking.old(take)) {
        const { phase } = root.dataset;
        const now = await taking.renew(take);
        if (root.dataset.phase !== phase) return;
        if (now !== take) return showTake(now);
    }
    if (take.open && extras.blocked()) return blockedRound(take.seed);
    history.replaceState(null, '', location.pathname + location.search);
    if (!take.open) return take.mine && !finishedOn(today) ? goOn() : extra();
    sfx.go();
    begin(take.seed, true, false, false, take.first);
    game.take = take;
    taking.start(game);
    startRound();
}

// One fight against the animal somebody came for (lib/extreme-diff.mjs), and then today's. Whoever has played today goes on
// with an extra round.
const warming = () => Boolean(game.warm) && !finishedOn(today);
function warm(foe, tapped) {
    made = { theme: 'warm-up', line: '', foes: [foe] };
    begin(Math.floor(Math.random() * EXTRAS), true, true);
    game.warm = true;
    startRound();
    // Tapped on another page (components/WhoBarely.astro): it walks in right behind its opponent.
    if (tapped !== foe.slug && models[foe.arena].has(tapped)) {
        $('[data-pick]').hidden = true;
        setTimeout(() => send(tapped), still ? 0 : 420);
    }
}

function next() {
    if (warming()) {
        history.replaceState(null, '', location.pathname + location.search);
        if (newDay()) return location.reload();
        return savedGame(today)?.startedAt ? start() : goOn(); // a clock that ran meanwhile is told about first
    }
    // Today may have gone on in another tab, or on another device, while this game was on.
    if (!game.practice && passed(savedGame(game.day))) return restart();
    if (game.picks.length < ROUNDS) return startRound();
    measure('puzzle_finish', { mode: mode(), score: totalOf(game.results) });
    over();
}

let stuck = false; // the animals could not be loaded, or are taking too long
function retry() {
    stuck = true;
    delete root.dataset.direct;
    delete root.dataset.coming;
    $('[data-play-text]').textContent = say('Try again');
    $('[data-play]').disabled = false;
}
// The taps that start a round, a fight or the next one have the most work behind them (0.2 to 0.4 seconds on a slow phone).
// An iPhone opens its keyboard only inside the tap itself, so there the buttons that lead to the text field work right away.
answerFirst(root, CSS.supports('-webkit-touch-callout', 'none') ? '[data-list] li' : '[data-play], [data-next], [data-again], [data-gold], [data-list] li');
$('[data-play]').addEventListener('click', () => {
    if (stuck || newDay()) return location.reload();
    if (game.take) return startTake(game.take);
    if (game.sent) { sfx.go(); return playSent(rivals.extra.seed, rivals.extra.animal, rivals.match); }
    if (wanted) { wanted = false; return extra(true); }
    goOn();
});
$('[data-next]').addEventListener('click', () => { sfx.select(); next(); });
$('[data-share]').addEventListener('click', () => finish.share(game, account, world, touch, $));
function extra(themed = false, day = nextSeed) {
    if (newDay()) return location.reload();
    const saved = !themed && resume && day === Number(resume[1]) && extras.resumed(day);
    if (!saved && extras.blocked()) return blockedRound(day, themed);
    sfx.go();
    const goal = !saved && !themed && root.dataset.phase === 'over' && game?.nextGoal;
    const pick = !goal && !saved && !themed && !startedExtra ? finish?.weeklyFight(today, pools.land) : null;
    const animal = themed ? undefined : saved?.[1] || pick?.animal || firstExtra(today, pools, goal?.animal);
    const chance = game?.chance;
    if (!saved && !pick && !themed && chance?.round != null && day === chance.seed && afterDaily()
        && extras.fresh(day) && freshSeed(chance.round) && chance.accepts(animal, keeps.current())) day = chance.round;
    begin(day, true, themed, false, animal);
    if (goal && game.animal === goal.animal) {
        game.goal = goal;
        measure('chase_start');
    }
    if (saved) game.start = saved[0];
    game.picker = pick;
    startRound();
}
async function calendar(day = null) {
    if (import.meta.env.PUBLIC_ABS_VIP === 'on') {
        const { pastDays } = await import('./past-days.js');
        return pastDays(root, today, (value) => { sfx.go(); begin(value, true, false, true); startRound(); }, day);
    }
}
if (import.meta.env.PUBLIC_ABS_VIP === 'on') {
    visitor.then(user => { $('[data-days]').hidden = today < 1 || !user?.vip; }); // whoever has it finds it here
    $('[data-days]').addEventListener('click', () => calendar());
}
$('[data-again]').addEventListener('click', () => {
    if (offerToday()) { sfx.go(); start(); }
    else if (game.again) { taking.again(); startTake(game.again); }
    else extra();
});
$('[data-gold]')?.addEventListener('click', () => { if (game.gold && root.dataset.phase === 'over') extra(); });
for (const button of root.querySelectorAll('[data-yesterday], [data-yesterday-first]')) button.addEventListener('click', () => {
    prepareFinish().then(() => finish.yesterday({ $, today, engine, models, animals, pools, thumb, resultFor, labelOf })).catch(retry);
});
for (const sheet of root.querySelectorAll('dialog')) sheet.addEventListener('click', (event) => { if (event.target === event.currentTarget || event.target.closest('[data-close]')) event.currentTarget.close(); });
function chooseActive() {
    if (matches[active]) choose(matches[active].s, list.children[active]);
    else refuse(input);
}
$('[data-pick]').addEventListener('submit', (event) => {
    event.preventDefault();
    chooseActive();
});
input.addEventListener('input', suggest);
input.addEventListener('keydown', (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || !matches.length) return;
    event.preventDefault();
    active = (active + step + matches.length) % matches.length;
    highlight();
});
// The keyboard can leave so little of a phone held sideways that the box ends up under it. Then the box comes first.
function boxFirst() {
    if (!root.classList.contains('typing')) return;
    const view = window.visualViewport;
    if (input.getBoundingClientRect().bottom > (view ? view.offsetTop + view.height : innerHeight)) input.scrollIntoView({ block: 'start' });
}
input.addEventListener('focus', () => { if (touch.matches) { root.classList.add('typing'); setTimeout(() => { toTop(); boxFirst(); }, 60); } });
(window.visualViewport || window).addEventListener('resize', boxFirst);
input.addEventListener('blur', () => root.classList.remove('typing'));
// Tapping an animal must not close the keyboard first, or the list would move from under the finger.
list.addEventListener('mousedown', (event) => event.preventDefault());
list.addEventListener('click', (event) => {
    const item = event.target.closest('li');
    if (item) choose(item.dataset.slug, item);
});
panic.addEventListener('mousedown', (event) => event.preventDefault());
panic.addEventListener('click', () => {
    if (root.dataset.phase !== 'pick' || sending) return;
    if (matches[active] && !blocked(matches[active])) {
        measure('xd_send');
        return chooseActive();
    }
    measure('xd_panic');
    const open = roster.filter((animal) => !blocked(animal) && (!WIN_KEEP || !NEVER_OURS.includes(animal.s)));
    choose(open[Math.floor(Math.random() * open.length)].s, panic, true);
});
const hurryUp = () => { skip = true; hurry?.(); };
$('[data-pit]').addEventListener('click', () => { if (root.dataset.phase === 'fight') hurryUp(); });
document.addEventListener('keydown', (event) => {
    if (root.dataset.phase !== 'fight' || event.repeat || ![' ', 'Enter', 'Escape'].includes(event.key) || event.target.closest('a, button, input, dialog')) return;
    event.preventDefault();
    hurryUp();
});
// Hearts are just for fun: nothing is counted or kept.
root.addEventListener('click', (event) => {
    const heart = event.target.closest('[data-like]');
    if (!heart) return;
    const on = heart.getAttribute('aria-pressed') !== 'true';
    heart.setAttribute('aria-pressed', String(on));
    if (on) sfx.select();
    if (on && !still) heart.firstElementChild.animate([{ transform: 'scale(.5)' }, { transform: 'scale(1.45)', offset: 0.45 }, { transform: 'none' }], { duration: 280, easing: 'ease-out' });
});

// A stalled connection never fails, it just never answers.
const patience = setTimeout(retry, 15000);
// The player's own language, with the jokes people write there.
const learned = learn(import.meta.glob('../../../data/tongues/daily/??.json'),
    import.meta.env.PUBLIC_ABS_VIP === 'on' ? import.meta.glob('../../../data/tongues/vip/??.json') : {});
const questions = document.querySelector('.about'); // under the start screen (pages/extreme-diff.astro)
function inWords() {
    translate(root);
    if (questions) translate(questions);
    midnight();
}
// Midnight on the visitor's own clock.
function midnight() {
    const node = document.querySelector('[data-local-time]');
    const next = new Date();
    next.setHours(24, 0, 0, 0);
    if (node) node.textContent = say('That’s {time} where you are.', { time: next.toLocaleTimeString(tongue() === 'en' ? [] : tongue(), { hour: 'numeric', minute: '2-digit' }) });
}
midnight();
learned.then((reader) => {
    if (!reader) return;
    for (const node of document.querySelectorAll('[data-in-english]')) node.hidden = true; // pages and answers that are only in English
    inWords();
    $('[data-day]').textContent = say('New every day: {n} fights, {seconds} seconds each', { n: ROUNDS, seconds: SECONDS });
});
if (questions) chooser(questions, learned);
// A player's guess or score can be from another device. Guests don't wait, and a stalled lookup still lets them play.
let member = false;
try { member = Boolean(localStorage.getItem('abs:in')); } catch { /* storage is blocked */ }
const accountReady = resume ? gamesSaved.then(extras.refresh)
    : take ? Promise.race([gamesSaved.then(extras.refresh), new Promise((resolve) => setTimeout(resolve, 4000))])
    : ((direct || go) && member || more) && Promise.race([visitor, new Promise((resolve) => setTimeout(resolve, 2000))]);
const theme = location.hash && !take && !sent && !direct && !more && !go && location.hash !== '#league' && import('../lib/extreme-sets.mjs');
let inLeague = location.pathname.startsWith('/league/') || location.hash === '#league';
try { inLeague ||= Boolean(localStorage.getItem('abs:leagues')); } catch { /* storage is blocked */ }
let met = inLeague || /^\/(beat|score)\//.test(location.pathname) || new URLSearchParams(location.search).has('beat');
try { met ||= Boolean(localStorage.getItem('abs-rivals')); } catch { /* storage is blocked */ }
const returning = sent || resume || take || archive || direct || more || member || finishedOn(today) || finishedOn(today - 1)
    || new URLSearchParams(location.search).has('from') || keptRounds().wait.length
    || Array.from({ length: 9 }, (_, i) => readGuess(today + 1 - i)).some(Boolean);
visitor.then(user => {
    if (user && game && root.dataset.phase === 'pick') drawGround();
    if (user && !returning) prepareFinish().catch(retry);
});
Promise.all([loadAnimalIndex(), learned, theme, accountReady, returning && prepareFinish(), inLeague && prepareLeague(), met && prepareRivals()]).then(async ([loaded, reader, themes]) => {
    sets = rivals?.match?.set ? await import('../lib/extreme-sets.mjs') : themes;
    made = sets && sets.setFrom(rivals?.match?.set || resume?.[2] || location.hash, tongue());
    wanted = Boolean(made);
    clearTimeout(patience);
    if (!loaded.length) throw new Error('No animals');
    roster = named(loaded);
    search = reader?.(roster).lookUp || null;
    if (reader) inWords(); // the animals of the example
    animals = new Map(roster.map((animal) => [animal.s, animal]));
    for (const animal of roster) {
        for (const arena of ['land', 'water']) if (canFight(animal, arena)) models[arena].set(animal.s, toModel(animal));
    }
    stuck = false;
    // #komodo-dragon, or another name that means one animal for sure. #komodo-dragon/leopard: the leopard has been sent.
    // #league: somebody wants to start one (pages/games-like-krillion.astro).
    const together = location.hash === '#league';
    const [asked, tapped] = take || sent || made || together || direct || more || go ? [] : location.hash.slice(1).toLowerCase().split('/');
    const slug = asked && (animals.has(asked) ? asked : lookUp(roster, asked.replace(/-/g, ' '), searchAnimals).sure?.s);
    const foe = slug && warmUp(slug, today, pools, arenaOf(engine, models, slug, pools));
    const hunt = take && animals.has(take[1]) && await prepareTake().then(({ find }) => find(take[1])).catch(() => null);
    const hunting = hunt && !hunt.offline;
    delete root.dataset.coming;
    if (more || resume || archive || go || (take && !hunting)) history.replaceState(null, '', location.pathname + location.search);
    if (rivals?.extra) {
        // No daily picks or running clock on the invitation, even if an account arrives late.
        game = { practice: true, sent: true, picks: [] };
        intro();
    } else if (sent && (!sent[2] || pools.land.includes(sent[2]))) playSent(Number(sent[1]), sent[2]);
    else if (resume) { wanted = false; extra(Boolean(made), Number(resume[1])); }
    else if (hunting) showTake(hunt);
    else if (archive) { start(); calendar(archive[1] ? Number(archive[1]) : null); }
    else if (more && (finishedOn(today) || honor && window.ABS_WEEK_FIGHT)) extra();
    else if (foe) warm(foe, tapped); else start(direct);
    // Somebody new to the game reads the start screen first, because the clock runs from the first fight on.
    if (go && root.dataset.phase === 'intro' && (returning || game.startedAt || game.picks.length)) goOn();
    opponent?.load(roster, search, animals);
    delete root.dataset.direct;
    async function openLeague() {
        if (TAKE && location.hash.startsWith('#take-')) return location.reload();
        if (location.hash !== '#league') return;
        history.replaceState(null, '', location.pathname + location.search);
        await prepareLeague();
        await league.open();
    }
    window.addEventListener('hashchange', () => openLeague().catch(retry));
    if (together) return openLeague();
}).catch(retry);

// A page left open past midnight, your time opens on the new day, or offers it under the score. The start screen also
// follows a game that another tab has taken further.
function checkDay() {
    if (document.hidden || !game) return;
    if (root.dataset.phase === 'guess') return opponent.countdown();
    if (['over', 'limit'].includes(root.dataset.phase) && newDay() && root.dataset.resume) {
        if (!extras.atDoors()) freshPage();
        return;
    }
    if (root.dataset.phase === 'over') {
        countdown();
        if (newDay() && (game.nextGoal || game.gold)) drawAgain();
    }
    if (root.dataset.phase === 'pick' && !game.practice && passed(savedGame(today))) return restart();
    if (root.dataset.phase !== 'intro') return;
    if (newDay()) freshPage();
    else if (!game.sent && (savedGame(today)?.picks.length || 0) > game.picks.length) start();
}
document.addEventListener('visibilitychange', () => {
    checkDay();
    if (!document.hidden && !newDay() && ['intro', 'over'].includes(root.dataset.phase)) keeps?.refresh();
    if (!document.hidden && (root.dataset.phase === 'over' || extras.atDoors())) extras.refresh();
});
window.addEventListener('pageshow', ({ persisted }) => {
    if (!persisted) return;
    checkDay();
    if (extras.atDoors()) extras.refresh();
});
setInterval(checkDay, 30000);
