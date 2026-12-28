// The game's page, in a browser or as a Discord Activity. It draws what the Worker says and sends one
// animal at a time: every result, score and answer comes back from there (src/boards.mjs).
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/big-shoulders-display/latin-800';
import '@fontsource/big-shoulders-display/latin-900';
import '../.build/site.css';
import './page.css';
import facing from '../../data/art-facing.json';
import { LABELS, ROUNDS, SECONDS, blows, canFight, rankOf, weight } from '../../astro/src/lib/extreme-diff.mjs';
import { lookUp } from '../../astro/src/lib/animal-names.mjs';
import { comments, notAnAnimal, taunt } from '../../astro/src/lib/extreme-diff-comments.mjs';
import { makeShow, still } from '../../astro/src/scripts/extreme-diff-show.js';
import { isSoundOn, setSound, sfx } from '../../astro/src/scripts/sfx.js';

const root = document.querySelector('[data-extreme]');
const $ = (selector) => root.querySelector(selector);
const show = makeShow(root);
const input = $('[data-input]');
const list = $('[data-list]');
const facesLeft = new Set(facing.left);
const said = new Set();
const esc = (value) => String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const picture = (animal, width, height) => `<img src="${animal.i}" width="${width}" height="${height}" alt="">`;

let animals = new Map();
let link = '';
const inDiscord = new URLSearchParams(location.search).has('frame_id');
let game = null; // what the Worker last told us: { day, open, done, sent, rounds, results, clock, ... }
let matches = [];
let active = 0;

/* ---------------------------------------------------------------- the Worker */

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Every step is safe to repeat. A bad connection is tried until it works. A Worker that is busy or can't save
// gets five tries, a refusal gets one, and then the player is told what the Worker said.
async function ask(path, body) {
    const slow = setTimeout(() => { $('[data-slow]').hidden = false; }, 1500);
    let tries = 0;
    try {
        for (let wait = 500; ; wait = Math.min(5000, wait * 2)) {
            let response = null;
            let answer = null;
            try {
                response = await fetch(path, {
                    method: body ? 'POST' : 'GET',
                    ...(body && { headers: { 'Content-Type': 'application/json', 'X-Clock': String(new Date().getTimezoneOffset()) }, body: JSON.stringify(body) }),
                    signal: AbortSignal.timeout(10000)
                });
                answer = await response.json();
            } catch { /* no connection, no answer in time, or Cloudflare's own error page */ }
            if (response?.ok && answer) return answer;
            if (response) {
                tries += 1;
                const refused = answer?.error && response.status < 500 && response.status !== 429;
                if (refused || tries >= 5) throw new Error(answer?.error || 'The game can’t be reached right now. Try again in a few minutes.');
            }
            await pause(wait);
        }
    } finally {
        clearTimeout(slow);
        $('[data-slow]').hidden = true;
    }
}
const play = async (step, more) => { game = await ask(`/api/play/${step}`, { link, day: game?.day, ...more }); };

/* ---------------------------------------------------------------- drawing */

function screen(name, phase = name) {
    for (const node of root.querySelectorAll('[data-screen]')) node.hidden = node.dataset.screen !== name;
    root.dataset.phase = phase;
    window.scrollTo(0, 0);
}

function setFighter(side, animal, maybe = false) {
    const node = show.sides[side];
    const img = node.querySelector('[data-art]');
    const question = node.querySelector('.xd-ask');
    node.classList.toggle('maybe', maybe);
    if (question) question.hidden = Boolean(animal);
    img.hidden = !animal;
    if (animal) {
        img.src = animal.m;
        img.style.cssText = `--ar:${animal.ar};--k:${animal.k}`;
        node.querySelector('.xd-body').classList.toggle('mirror', facesLeft.has(animal.s) === (side === 'you'));
    }
    const tag = $(`[data-tag="${side}"]`);
    tag.querySelector('b').textContent = animal ? animal.n : 'Your animal';
    tag.querySelector('small').textContent = animal ? weight(animal.w) : '';
    tag.classList.toggle('long', animal?.n.length > 15);
}
// The heavier animal stands taller, softened so a meerkat facing an elephant can still be seen.
function setSizes(mine, them) {
    const top = Math.max(mine?.w || 0, them.w);
    const size = (animal) => Math.max(0.46, Math.min(1, (animal.w / top) ** 0.14)).toFixed(3);
    show.sides.you.style.setProperty('--s', mine ? size(mine) : 1);
    show.sides.them.style.setProperty('--s', size(them));
}
function drawScore(results) {
    [...$('[data-pips]').children].forEach((pip, index) => {
        const result = results[index];
        pip.className = result ? `g-${result.grade}` : index === results.length ? 'now' : '';
        pip.setAttribute('aria-label', result ? `Fight ${index + 1}: ${LABELS[result.grade]}, ${result.points} points` : `Fight ${index + 1}`);
    });
    $('[data-score]').textContent = results.reduce((sum, result) => sum + result.points, 0);
}

/* ---------------------------------------------------------------- picking */

let ends = 0;
let ticking = 0;
let lastSecond = null;

async function startRound() {
    const at = game.results.length;
    const { slug, arena } = game.rounds[at];
    const them = animals.get(slug);
    const wet = arena === 'water';
    root.dataset.arena = arena;
    screen('game', 'wait');
    $('[data-verdict]').hidden = true;
    $('[data-chat]').hidden = true;
    $('[data-pick]').hidden = false;
    $('[data-ask]').innerHTML = `Who <b>barely</b> beats a${/^[aeiou]/i.test(them.n) ? 'n' : ''} ${esc(them.n)}${wet ? ' underwater' : ''}?`;
    show.reset();
    setFighter('you', null);
    setFighter('them', them);
    setSizes(null, them);
    show.health('you', 100);
    show.health('them', 100);
    drawScore(game.results);
    drawClock(SECONDS);
    input.value = '';
    input.disabled = true;
    list.replaceChildren();
    matches = [];
    $('[data-hint]').textContent = '';
    show.enter('them');
    // The clock starts when the Worker says so. A game picked up again keeps the time it had left.
    if (game.clock === null) {
        try { await play('open', { round: at }); } catch (error) { return stop(error); }
        // It ran out on the way here, on a very slow connection.
        if (game.results.length > at) return startOver();
    }
    ends = performance.now() + game.clock;
    lastSecond = null;
    root.dataset.phase = 'pick';
    input.disabled = false;
    input.focus({ preventScroll: true });
    suggest();
    show.speak(taunt('start', { them, wet, final: at === ROUNDS - 1 }));
    clearInterval(ticking);
    ticking = setInterval(tick, 200);
    if (game.rounds[at + 1]) new Image().src = animals.get(game.rounds[at + 1].slug).m;
}
const startOver = () => (game.done ? over() : startRound());

function drawClock(left) {
    const clock = $('[data-clock]');
    clock.style.setProperty('--left', (left / SECONDS).toFixed(3));
    clock.classList.toggle('low', left <= 5);
    clock.querySelector('b').textContent = Math.ceil(left);
}
function tick() {
    const left = Math.max(0, (ends - performance.now()) / 1000);
    const second = Math.ceil(left);
    drawClock(left);
    if (second !== lastSecond && second <= 5 && second > 0) sfx.countdown();
    lastSecond = second;
    // Time's up: an animal already picked out in the list still gets to fight.
    if (left <= 0) send(input.value.trim().length > 1 && matches[active] && !blocked(matches[active]) ? matches[active].s : null);
}

// Why an animal can't enter this fight, or nothing when it can.
function blocked(animal) {
    const { slug, arena } = game.rounds[game.results.length];
    if (animal.s === slug) return 'That’s who you’re fighting';
    if (game.results.some((result) => result.slug === animal.s)) return 'Already fought today';
    if (!canFight(animal, arena)) return arena === 'water' ? 'Can’t fight underwater' : 'Can’t fight on land';
    return '';
}

// The whole name first, then whole words ("bear" means a Polar Bear before a Bearded Vulture), then names that
// start that way, then any word in the name, then anywhere in it. Animals that can't enter come last.
function search(query) {
    const words = query.toLowerCase();
    const place = (name) => {
        const parts = name.split(/[\s-]+/);
        return name === words ? 0 : parts.includes(words) ? 1 : name.startsWith(words) ? 2 : parts.some((part) => part.startsWith(words)) ? 3 : name.includes(words) ? 4 : 9;
    };
    const roster = [...animals.values()];
    const found = roster
        .map((animal) => ({ animal, rank: place(animal.n.toLowerCase()) }))
        .filter(({ rank }) => rank < 9)
        .sort((a, b) => Boolean(blocked(a.animal)) - Boolean(blocked(b.animal)) || a.rank - b.rank || a.animal.n.localeCompare(b.animal.n))
        .map(({ animal }) => animal);
    return lookUp(roster, query, () => found).found.slice(0, 6);
}
function suggest() {
    const query = input.value.trim();
    matches = query ? search(query) : [];
    active = 0;
    list.innerHTML = matches.map((animal, index) => {
        const why = blocked(animal);
        return `<li role="option" id="xd-option-${index}" data-slug="${animal.s}"${why ? ' aria-disabled="true"' : ''}>${picture(animal, 46, 40)}<span>${esc(animal.n)}<small>${why || weight(animal.w)}</small></span></li>`;
    }).join('');
    input.setAttribute('aria-expanded', String(matches.length > 0));
    $('[data-hint]').textContent = matches.length ? '' : query
        ? notAnAnimal(query) || 'No animal by that name. Try another.'
        : game.results.length ? 'Any animal you haven’t used today.' : 'Too strong scores almost nothing. Too weak gets cooked. Weight is a good clue.';
    highlight();
}
function highlight() {
    [...list.children].forEach((item, index) => item.setAttribute('aria-selected', String(index === active)));
    const animal = matches[active];
    if (animal) input.setAttribute('aria-activedescendant', `xd-option-${active}`);
    else input.removeAttribute('aria-activedescendant');
    const ready = animal && !blocked(animal) ? animal : null;
    setFighter('you', ready, Boolean(ready));
    setSizes(ready, animals.get(game.rounds[game.results.length].slug));
}
function choose(animal) {
    if (!animal || root.dataset.phase !== 'pick') return;
    if (blocked(animal)) sfx.error();
    else send(animal.s);
}

/* ---------------------------------------------------------------- the fight */

// A pause the player can cut short by tapping the arena.
let skip = false;
let hurry = null;
const wait = (ms) => new Promise((resolve) => {
    if (skip || still) return resolve();
    const timer = setTimeout(done, ms);
    function done() { clearTimeout(timer); hurry = null; resolve(); }
    hurry = done;
});

async function brawl(result, words) {
    const steps = blows(result, words);
    const tight = result.hp <= 15;
    const rout = result.hp > 70;
    const winner = result.end === 'loss' ? 'them' : 'you';
    let now = { you: 100, them: 100 };
    sfx.whoosh();
    show.enter('you');
    await wait(480);
    for (const [index, after] of steps.entries()) {
        const last = index === steps.length - 1;
        if (last && tight) {
            show.hush(true);
            sfx.heartbeat();
            await wait(900);
        }
        if (rout) show.charge(winner, { jump: winner === 'them' });
        else { show.lunge('you'); show.lunge('them'); }
        await wait(rout && winner === 'them' ? 440 : 325);
        if (!skip) {
            if (last) sfx.crit(); else sfx.hit();
            show.impact(last ? 1.5 : 0.8, rout ? (winner === 'you' ? 68 : 32) : 50);
            for (const side of ['you', 'them']) if (now[side] > after[side]) show.damage(side, now[side] - after[side]);
        }
        show.health('you', after.you);
        show.health('them', after.them);
        now = after;
        if (!last) await wait(340);
    }
    show.hush(false);
    if (result.end === 'draw') {
        show.finish('you', 'fall');
        show.finish('them', 'fall');
    } else {
        show.finish(show.other(winner), rout ? (winner === 'you' ? 'launch' : 'flat') : 'fall');
        show.won(winner, { tired: tight });
    }
    sfx.ko();
    await wait(450);
}

async function send(slug) {
    if (root.dataset.phase !== 'pick') return;
    root.dataset.phase = 'wait';
    clearInterval(ticking);
    input.disabled = true;
    const at = game.results.length;
    const { arena, slug: foe } = game.rounds[at];
    const them = animals.get(foe);
    try { await play('pick', { round: at, pick: slug }); } catch (error) { return stop(error); }
    // What the Worker kept is what fights: null when the pick reached it too late.
    const result = game.results[at];
    const mine = animals.get(result.slug) || null;
    const words = `${game.day}:${at}:${result.slug}:${foe}`;
    root.dataset.phase = 'fight';
    root.classList.remove('typing');
    input.blur();
    $('[data-pick]').hidden = true;
    show.speak('');
    window.scrollTo(0, 0);
    setFighter('you', mine);
    setSizes(mine, them);
    skip = false;
    if (mine) await brawl(result, words);
    else {
        sfx.lose();
        show.finish('you', 'fall');
        await wait(700);
    }
    show.stamp(LABELS[result.grade], result.grade);
    if (result.grade === 'extreme') {
        show.goal(true);
        sfx.win();
        show.confetti(70);
        show.cameras(26);
    } else if (result.end === 'win') sfx.impact();
    else sfx.lose();
    root.dataset.phase = 'verdict';
    drawScore(game.results.slice(0, at + 1));
    const line = result.end === 'none' ? (slug ? 'That pick arrived after the time ran out' : 'You ran out of time')
        : result.end === 'draw' ? 'Both hit the floor. Nobody wins'
            : `${esc((result.end === 'win' ? mine : them).n)} won with ${result.hp} HP left`;
    $('[data-verdict]').hidden = false;
    $('[data-verdict]').className = `xd-verdict g-${result.grade}`;
    $('[data-line]').innerHTML = `<b>${result.points ? `+${result.points}` : 0}</b><span><span class="visually-hidden">${LABELS[result.grade]}. </span>${line}</span>`;
    $('[data-comments]').innerHTML = comments({ words, result, mine, them, wet: arena === 'water', said }).map(({ slug: who, name, text }) => {
        const animal = animals.get(who);
        return `<li>${picture(animal, 40, 40)}<p><b>${esc(name || animal.n)}</b><span>${esc(text)}</span></p></li>`;
    }).join('');
    $('[data-next]').textContent = game.done ? 'See your score' : 'Next fight';
    $('[data-next]').focus({ preventScroll: true });
}

/* ---------------------------------------------------------------- the score and the board */

const SENT = {
    updated: 'Sent. The board in the channel shows your result.',
    posted: 'Sent. The board is in the channel now.',
    blocked: 'Your result is on the board, but Discord didn’t let the app change its message. Press Refresh board under it.'
};
const how = ({ grade, end, hp }) => (end === 'win' ? `${LABELS[grade]}, ${hp} HP left` : LABELS[grade]);

function drawBoard() {
    $('[data-send]').hidden = game.sent;
    const more = game.more ? `<li class="dc-empty">and ${game.more} more</li>` : '';
    $('[data-board]').innerHTML = game.board.map(({ you, place, name, score, results }) => `<li${you ? ' class="you"' : ''}>
        <span class="dc-place">${place}</span>
        <span class="dc-who">${esc(name)}${you ? ' (you)' : ''}<span class="xd-strip">${results.map(({ grade }) => `<i class="g-${grade}"></i>`).join('')}</span></span>
        <b>${score}</b></li>`).join('') + more || '<li class="dc-empty">Nobody has sent a result yet.</li>';
    $('[data-fights]').innerHTML = game.rounds.map(({ slug, arena }, index) => {
        const them = animals.get(slug);
        const best = game.answers[index];
        const line = (who, result) => `<li class="g-${result.grade}">${result.slug ? picture(animals.get(result.slug), 40, 34) : '<i>⏰</i>'}<span><small>${esc(who)}</small>${result.slug ? esc(animals.get(result.slug).n) : 'Nobody'}</span><em>${how(result)}</em></li>`;
        return `<li><h4>${picture(them, 46, 38)}${esc(them.n)}${arena === 'water' ? ' <small>in the water</small>' : ''}</h4><ul>
            ${line('You', game.results[index])}
            ${game.board.filter(({ you }) => !you).map(({ name, results }) => line(name, results[index])).join('')}
            ${line('Closest win', { ...best, end: 'win' })}</ul></li>`;
    }).join('');
}

function over() {
    clearInterval(ticking);
    screen('over');
    root.dataset.arena = 'land';
    $('[data-kind]').textContent = `Day ${game.day + 1}, ${game.name}`;
    $('[data-title]').textContent = rankOf(game.score, game.results.map(({ grade }) => grade)).title;
    $('[data-total]').textContent = game.score;
    $('[data-strip]').innerHTML = game.results.map(({ grade }) => `<li class="g-${grade}"></li>`).join('');
    $('[data-status]').textContent = game.sent ? 'Your result is on the board in the channel.' : '';
    drawBoard();
    $('[data-title]').focus({ preventScroll: true });
}

$('[data-send]').addEventListener('click', async ({ currentTarget: button }) => {
    button.disabled = true;
    sfx.select();
    try {
        await play('send');
        $('[data-status]').textContent = SENT[game.message];
        drawBoard();
    } catch (error) { $('[data-status]').textContent = error.message; }
    button.disabled = false;
});

/* ---------------------------------------------------------------- starting */

function intro(note = '') {
    clearInterval(ticking);
    screen('intro');
    const button = $('[data-play]');
    button.disabled = !game?.open;
    button.textContent = !game?.open ? 'Not open' : game.results.length ? `Keep going: fight ${game.results.length + 1}` : 'Play';
    $('[data-intro-note]').textContent = note || (game?.results.length && game.results.at(-1).slug === null ? `Fight ${game.results.length} ran out of time while you were away.` : '');
}
// The Worker refused: say why, and show where the game really stands.
async function stop({ message }) {
    try { await play('state'); } catch { game = null; }
    if (game?.done) over(); else intro(message);
}

async function start() {
    try {
        const roster = ask('/animals.json');
        if (inDiscord) {
            const { signIn } = await import('./activity.js');
            ({ link } = await ask('/api/activity', await signIn()));
        } else link = new URLSearchParams(location.hash.slice(1)).get('t') || '';
        if (!link) throw new Error('Type /extremediff in your Discord server, then press Play.');
        animals = new Map((await roster).map((animal) => [animal.s, animal]));
        await play('state');
    } catch (error) { return intro(error.message || 'Something went wrong. Close the game and open it again.'); }
    if (game.done) over();
    else if (!game.open) intro('This day is over. Type /extremediff in the channel for the new fights.');
    else if (game.clock !== null) startRound();
    else intro();
}

// A link inside Discord's own frame doesn't open anything.
for (const node of root.querySelectorAll('[data-site]')) node.hidden = inDiscord;
const drawSound = () => { $('[data-sound]').textContent = `Sound: ${isSoundOn() ? 'on' : 'off'}`; };
drawSound();
$('[data-sound]').addEventListener('click', () => { setSound(!isSoundOn()); drawSound(); });
$('[data-play]').addEventListener('click', () => { sfx.go(); startRound(); });
$('[data-next]').addEventListener('click', () => { sfx.select(); startOver(); });
$('[data-pit]').addEventListener('click', () => { if (root.dataset.phase === 'fight') { skip = true; hurry?.(); } });
$('[data-pick]').addEventListener('submit', (event) => { event.preventDefault(); choose(matches[active]); });
input.addEventListener('input', suggest);
input.addEventListener('keydown', (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || !matches.length) return;
    event.preventDefault();
    active = (active + step + matches.length) % matches.length;
    highlight();
});
const touch = matchMedia('(pointer: coarse)');
input.addEventListener('focus', () => { if (touch.matches) { root.classList.add('typing'); setTimeout(() => window.scrollTo(0, 0), 60); } });
input.addEventListener('blur', () => root.classList.remove('typing'));
// Tapping an animal must not close the keyboard first, or the list would move from under the finger.
for (const node of [list, $('[data-panic]')]) node.addEventListener('mousedown', (event) => event.preventDefault());
list.addEventListener('click', (event) => choose(animals.get(event.target.closest('li')?.dataset.slug)));
$('[data-panic]').addEventListener('click', () => {
    const free = [...animals.values()].filter((animal) => !blocked(animal));
    choose(free[Math.floor(Math.random() * free.length)]);
});
// Back from Discord: friends may have finished in the meantime.
document.addEventListener('visibilitychange', async () => {
    if (document.hidden || root.dataset.phase !== 'over') return;
    try { await play('state'); drawBoard(); } catch { /* the board stays as it was */ }
});
start();
