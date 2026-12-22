// Runs the Barely game (components/Barely.astro). The rules, the deal and the scoring live in lib/barely.mjs.
import engineModule from '../../../js/battle-engine.js';
import pools from '../../../data/barely-fighters.json';
import facing from '../../../data/art-facing.json';
import { ROUNDS, SECONDS, MAX_SCORE, dayNumber, untilNext, deal, canFight, fight, closest, streak, titleFor, squares, shuffled } from '../lib/barely.mjs';
import { toModel } from './fighter.js';
import { loadAnimalIndex, searchAnimals, artVars, escapeHtml as esc } from './site.js';
import { measure } from './analytics.js';
import { sfx, shake } from './sfx.js';

const engine = engineModule || globalThis.ABSBattleEngine;
const root = document.querySelector('[data-barely]');
const $ = (selector) => root.querySelector(selector);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)');
const today = dayNumber(Date.now());
const params = new URLSearchParams(location.search);
const whole = (name, max) => (/^\d{1,5}$/.test(params.get(name) || '') && Number(params.get(name)) <= max ? Number(params.get(name)) : null);
const friend = whole('beat', MAX_SCORE);
const friendDay = whole('day', 99999);

// Cutouts that look left (checked by eye); the rest look right or straight ahead.
const facesLeft = new Set(facing.left);

const input = $('[data-input]');
const list = $('[data-list]');
const pit = $('[data-pit]');
const sides = { you: $('[data-side="you"]'), them: $('[data-side="them"]') };
let roster = [];
let animals = new Map();
const models = { land: new Map(), water: new Map() };
let game = null; // { day, practice, rounds, picks, startedAt, results }
let matches = [];
let active = 0;
let ticking = 0;
let hurry = null;

/* ---------------------------------------------------------------- saving */

const keyFor = (day) => `abs-barely-${day}`;
function read(day) {
    try { return JSON.parse(localStorage.getItem(keyFor(day))) || null; } catch { return null; }
}
function save() {
    if (game.practice) return;
    try {
        localStorage.setItem(keyFor(game.day), JSON.stringify({ picks: game.picks, startedAt: game.startedAt }));
        localStorage.removeItem(keyFor(game.day - 61));
    } catch { /* private browsing: the game still plays, it just isn't kept */ }
}
const finishedOn = (day) => read(day)?.picks?.length === ROUNDS;

/* ---------------------------------------------------------------- small helpers */

const NOTHING = { percent: 0, probability: 0, end: 'none', points: 0, grade: 'none' };
const resultFor = (slug, round) => (slug ? fight(engine, models[round.arena].get(slug), models[round.arena].get(round.slug), round.arena) : NOTHING);
const total = () => game.results.reduce((sum, result) => sum + result.points, 0);
const the = (animal) => `the ${esc(animal.n)}`;
const The = (animal) => `The ${esc(animal.n)}`;
const STAMPS = { barely: 'Barely!', close: 'Close', easy: 'Too easy', overkill: 'Overkill', draw: 'Draw', loss: 'Dead', none: 'Too slow' };

function weight(kg) {
    const pounds = kg * 2.20462;
    if (pounds >= 10) return `${Math.round(pounds).toLocaleString('en-US')} lb`;
    if (pounds >= 1) return `${pounds.toFixed(1)} lb`;
    const ounces = pounds * 16;
    return ounces >= 1 ? `${Math.round(ounces)} oz` : 'Under an ounce';
}

// A pause the player can cut short by tapping the pit.
let skip = false;
const wait = (ms) => new Promise((resolve) => {
    if (skip || still) return resolve();
    const timer = setTimeout(done, ms);
    function done() { clearTimeout(timer); hurry = null; resolve(); }
    hurry = done;
});

function setArt(side, animal, { maybe = false } = {}) {
    const node = sides[side];
    const img = node.querySelector('[data-art]');
    node.classList.remove('won', 'down', 'tired');
    node.classList.toggle('maybe', maybe);
    const body = node.querySelector('.by-body');
    body.getAnimations().forEach((animation) => animation.cancel());
    body.style.transformOrigin = '';
    const ask = node.querySelector('.by-ask');
    if (ask) ask.hidden = Boolean(animal);
    img.hidden = !animal;
    if (animal) {
        if (img.getAttribute('src') !== animal.m) img.src = animal.m;
        img.style.cssText = artVars(animal);
        body.classList.toggle('mirror', facesLeft.has(animal.s) === (side === 'you'));
    }
    node.querySelector('[data-name]').textContent = animal ? animal.n : 'Your animal';
    node.querySelector('[data-fact]').textContent = animal ? weight(animal.w) : 'Pick one below';
}

// The heavier animal stands taller, softened so a meerkat facing an elephant can still be seen.
function setSizes(mine, theirs) {
    const top = Math.max(mine?.w || 0, theirs.w);
    const size = (animal) => Math.max(0.46, Math.min(1, (animal.w / top) ** 0.14));
    sides.you.style.setProperty('--s', mine ? size(mine).toFixed(3) : 1);
    sides.them.style.setProperty('--s', size(theirs).toFixed(3));
}

function setMeter(percent) {
    const meter = $('[data-meter]');
    meter.style.setProperty('--p', `${Math.max(0, Math.min(100, percent))}%`);
    $('[data-percent]').textContent = `${Math.round(percent)}%`;
}

function drawPips() {
    [...$('[data-pips]').children].forEach((pip, index) => {
        const result = game.results[index];
        pip.className = result ? `g-${result.grade}` : index === game.results.length ? 'now' : '';
        pip.setAttribute('aria-label', result ? `Fight ${index + 1}: ${result.points} points` : `Fight ${index + 1}`);
    });
    $('[data-score]').textContent = total();
}

function show(screen, phase = screen) {
    for (const node of root.querySelectorAll('[data-screen]')) node.hidden = node.dataset.screen !== screen;
    root.dataset.phase = phase;
}
const toTop = () => {
    window.scrollTo({ top: 0 });
    document.querySelector('.screen')?.scrollTo({ top: 0 });
};

/* ---------------------------------------------------------------- picking */

function startRound() {
    const round = game.rounds[game.picks.length];
    const them = animals.get(round.slug);
    if (!game.startedAt) game.startedAt = Date.now();
    save();
    skip = false;
    root.dataset.arena = round.arena;
    show('game', 'pick');
    $('[data-stamp]').hidden = true;
    $('[data-verdict]').hidden = true;
    $('[data-pick]').hidden = false;
    $('[data-meter]').className = 'by-meter';
    $('[data-place]').textContent = `Fight ${game.picks.length + 1} of ${ROUNDS} · ${round.arena === 'water' ? 'Underwater' : 'On land'}`;
    $('[data-ask]').innerHTML = `Who <b>barely</b> beats a${/^[aeiou]/i.test(them.n) ? 'n' : ''} ${esc(them.n)}?`;
    setArt('you', null);
    setArt('them', them);
    setSizes(null, them);
    drawPips();
    input.value = '';
    input.disabled = false;
    suggest();
    toTop();
    input.focus({ preventScroll: true });
    if (!still) {
        sides.them.querySelector('.by-body').animate([{ transform: 'translateX(70%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,1.2,.4,1)' });
    }
    // The next opponent's picture is ready before its fight starts.
    const next = game.rounds[game.picks.length + 1];
    if (next) new Image().src = animals.get(next.slug).m;
    clearInterval(ticking);
    ticking = setInterval(tick, 200);
    lastSecond = null;
    tick();
}

let lastSecond = null;
function tick() {
    const left = Math.max(0, SECONDS - (Date.now() - game.startedAt) / 1000);
    const seconds = Math.ceil(left);
    const clock = $('[data-clock]');
    clock.style.setProperty('--left', (left / SECONDS).toFixed(3));
    clock.classList.toggle('low', seconds <= 5);
    if (seconds !== lastSecond) {
        $('[data-seconds]').textContent = seconds;
        if (seconds <= 5 && seconds > 0 && lastSecond !== null) sfx.countdown();
        lastSecond = seconds;
    }
    // Time's up: an animal already picked out in the list still gets to fight.
    if (left <= 0) send(input.value.trim().length > 1 && matches[active] && !blocked(matches[active]) ? matches[active].s : null);
}

// Why an animal can't enter this fight, or nothing when it can.
function blocked(animal) {
    const round = game.rounds[game.picks.length];
    if (animal.s === round.slug) return 'That’s who you’re fighting';
    if (game.picks.includes(animal.s)) return 'Already fought today';
    if (!canFight(animal, round.arena)) return round.arena === 'water' ? 'Can’t fight underwater' : 'Can’t fight on land';
    return '';
}

function suggest() {
    const query = input.value.trim();
    // Animals that can enter come first, then whole words: "bear" means a Polar Bear before a Bearded Vulture.
    const word = query.toLowerCase();
    const rank = (animal) => (blocked(animal) ? 2 : 0) + (animal.n.toLowerCase().split(/[\s-]+/).includes(word) ? 0 : 1);
    matches = (query ? searchAnimals(roster, query, 40) : []).sort((a, b) => rank(a) - rank(b)).slice(0, 6);
    active = 0;
    list.innerHTML = matches.map((animal, index) => {
        const why = blocked(animal);
        return `<li role="option" id="by-option-${index}" data-slug="${animal.s}" aria-selected="false"${why ? ' aria-disabled="true"' : ''}><img src="${animal.i}" width="46" height="40" alt=""><span>${esc(animal.n)}${why ? `<small>${why}</small>` : ''}</span></li>`;
    }).join('');
    input.setAttribute('aria-expanded', String(matches.length > 0));
    $('[data-hint]').textContent = matches.length ? '' : query
        ? 'No animal by that name. Try another.'
        : `${game.picks.length ? 'Any animal you haven’t used today.' : 'Too strong is worth almost nothing. Too weak and it’s dead.'}`;
    highlight();
}

function highlight() {
    [...list.children].forEach((item, index) => item.setAttribute('aria-selected', String(index === active)));
    const animal = matches[active];
    if (animal) input.setAttribute('aria-activedescendant', `by-option-${active}`);
    else input.removeAttribute('aria-activedescendant');
    const them = animals.get(game.rounds[game.picks.length].slug);
    const ready = animal && !blocked(animal) ? animal : null;
    setArt('you', ready, { maybe: Boolean(ready) });
    setSizes(ready, them);
}

function refuse(item) {
    sfx.error();
    item?.animate?.([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 200 });
}

function choose(slug, item) {
    const animal = animals.get(slug);
    if (!animal || root.dataset.phase !== 'pick') return;
    if (blocked(animal)) refuse(item);
    else send(slug);
}

/* ---------------------------------------------------------------- the fight */

const rand = (min, max) => min + Math.random() * (max - min);
function burst(count, { x = 50, y = 58, color = '#ffd34d', spread = 190, size = 13 } = {}) {
    if (still) return;
    const fx = $('[data-fx]');
    for (let i = 0; i < count; i += 1) {
        const dot = document.createElement('i');
        const angle = rand(0, Math.PI * 2);
        const far = rand(0.35, 1) * spread;
        const width = rand(0.4, 1) * size;
        dot.style.cssText = `left:${x}%;top:${y}%;width:${width}px;height:${width}px;background:${color}`;
        fx.append(dot);
        dot.animate([
            { transform: 'translate(-50%,-50%)', opacity: 1 },
            { transform: `translate(${Math.cos(angle) * far}px, ${Math.sin(angle) * far * 0.75}px) scale(.2)`, opacity: 0 }
        ], { duration: rand(420, 900), easing: 'cubic-bezier(.1,.7,.3,1)' }).onfinish = () => dot.remove();
    }
}
function flash() {
    if (still) return;
    const ring = document.createElement('i');
    ring.style.cssText = 'left:50%;top:58%;width:220px;height:220px;margin:-110px;background:radial-gradient(closest-side,#fff,rgba(255,214,90,.85) 35%,transparent)';
    $('[data-fx]').append(ring);
    ring.animate([{ transform: 'scale(.2)', opacity: 1 }, { transform: 'scale(1.5)', opacity: 0 }], { duration: 260 }).onfinish = () => ring.remove();
}

// The needle swings both ways and settles; the tighter the fight, the longer and wider it swings.
function swing(to, duration, amount) {
    if (still) { setMeter(to); return Promise.resolve(); }
    return new Promise((resolve) => {
        const from = performance.now();
        const frame = (now) => {
            const t = skip ? 1 : Math.min(1, (now - from) / duration);
            const calm = (1 - t) ** 1.4;
            setMeter(to + (50 - to) * (1 - t) ** 3 + Math.sin(t * Math.PI * 7) * amount * calm);
            if (t < 1) requestAnimationFrame(frame);
            else resolve();
        };
        requestAnimationFrame(frame);
    });
}

function lunge(side) {
    if (still) return;
    const way = side === 'you' ? 1 : -1;
    // Far enough to meet in the middle, whatever the screen's width.
    const [a, b] = [sides.you.getBoundingClientRect(), sides.them.getBoundingClientRect()];
    const reach = Math.max(0, b.left - a.right) / 2 + a.width * 0.24;
    sides[side].querySelector('.by-body').animate([
        { transform: 'none', easing: 'ease-out' },
        { transform: `translateX(${-9 * way}%) rotate(${-5 * way}deg)`, offset: 0.3, easing: 'cubic-bezier(.7,0,1,.6)' },
        { transform: `translate(${reach * way}px, -5%) rotate(${9 * way}deg)`, offset: 0.58, easing: 'ease-out' },
        { transform: 'none' }
    ], { duration: 560 });
}

function finish(side, how) {
    const node = sides[side];
    const way = side === 'you' ? -1 : 1;
    node.classList.add('down');
    const wet = root.dataset.arena === 'water';
    const body = node.querySelector('.by-body');
    const img = node.querySelector('[data-art]');
    // It tips over around its own middle, then drops until its side rests on the sand.
    const drop = (img.offsetHeight - img.offsetWidth) / 2;
    if (how !== 'launch') body.style.transformOrigin = wet ? '50% 50%' : `50% calc(100% - ${img.offsetHeight / 2}px)`;
    const end = how === 'launch'
        ? [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.85 }, { transform: `translate(${115 * way}%, -190%) rotate(${900 * way}deg) scale(.12)`, opacity: 0 }]
        : wet
            ? [{ transform: 'none' }, { transform: `translateY(-10%) rotate(${180 * way}deg)` }]
            : [{ transform: 'none' }, { transform: `translate(${5 * way}%, ${drop * 0.4 - 26}px) rotate(${42 * way}deg)`, offset: 0.42 }, { transform: `translate(${8 * way}%, ${drop}px) rotate(${90 * way}deg)` }];
    body.animate(end, { duration: still ? 1 : how === 'launch' ? 850 : 620, easing: 'cubic-bezier(.3,.1,.5,1)', fill: 'forwards' });
}

function stamp(result) {
    const node = $('[data-stamp]');
    node.textContent = STAMPS[result.grade];
    node.className = `by-stamp g-${result.grade}`;
    node.hidden = false;
    if (!still) node.animate([{ transform: 'scale(3.4)', opacity: 0 }, { transform: 'scale(.92)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 300, easing: 'ease-in' });
}

// The words under a finished fight. The same fight always reads the same.
function verdictLine(result, mine, theirs) {
    const say = (options) => shuffled(options, `${mine?.s}:${theirs.s}`)[0];
    if (result.grade === 'none') return `Nobody showed up. ${The(theirs)} wins.`;
    if (result.grade === 'barely') return say([`${The(mine)} is limping home. Perfect.`, `${The(mine)} won by a whisker.`, `One wrong step and ${the(mine)} was lunch.`, `${The(mine)} needs a nap and a doctor.`]);
    if (result.grade === 'close') return say([`Good scrap. Try something a little weaker.`, `${The(mine)} has a scratch. Get closer.`, `Close, but ${the(mine)} had it under control.`]);
    if (result.grade === 'easy') return say([`${The(mine)} barely broke a sweat.`, `Too strong. ${The(theirs)} never had a real chance.`, `${The(mine)} is already bored.`]);
    if (result.grade === 'overkill') return say([`That wasn’t a fight. That was a snack.`, `${The(theirs)} would like to speak to a manager.`, `Bully. ${The(theirs)} is in orbit.`]);
    if (result.grade === 'draw') return `Dead even. Both passed out, and nobody wins.`;
    return result.percent >= 40
        ? say([`So close. ${The(mine)} fell just short.`, `${The(mine)} almost had it. Almost.`])
        : result.percent >= 15
            ? say([`${The(mine)} trusted you.`, `${The(mine)} gave it everything. It wasn’t enough.`, `Rest easy, ${esc(mine.n)}.`])
            : say([`Why would you do that to ${the(mine)}?`, `${The(mine)} is gone. That’s on you.`, `Someone has to call the family of ${the(mine)}.`]);
}

let sending = false;
async function send(slug) {
    if (sending || root.dataset.phase !== 'pick') return;
    sending = true;
    clearInterval(ticking);
    const round = game.rounds[game.picks.length];
    const used = game.picks.filter(Boolean);
    const mine = slug ? animals.get(slug) : null;
    const them = animals.get(round.slug);
    const result = resultFor(slug, round);
    const missed = closest(engine, models[round.arena], round.slug, round.arena, [...used, slug].filter(Boolean));
    if (!game.picks.length) measure('puzzle_start', { mode: game.practice ? 'practice' : friend === null ? 'daily' : 'friend' });
    // Saved before the show, so closing the page mid-fight can't undo a pick.
    game.picks.push(slug);
    game.results.push(result);
    game.startedAt = null;
    save();
    root.dataset.phase = 'fight';
    input.blur();
    input.disabled = true;
    root.classList.remove('typing');
    $('[data-pick]').hidden = true;
    const cheer = $('[data-cheer]');
    cheer.hidden = !mine;
    if (mine) cheer.firstElementChild.textContent = `Come on, ${mine.n}!`;
    toTop();
    setArt('you', mine);
    setSizes(mine, them);
    setMeter(50);

    if (!mine) {
        sfx.lose();
        setMeter(0);
    } else {
        const tight = Math.abs(result.percent - 50) <= 6;
        const rout = result.percent >= 88 || result.percent <= 12;
        const clashes = rout ? 1 : tight ? 4 : 2;
        sfx.whoosh();
        sides.you.querySelector('.by-body').animate(still ? [] : [{ transform: 'translateX(-80%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.2,1.3,.4,1)' });
        await wait(420);
        const swinging = swing(result.percent, clashes * 600 + (tight ? 500 : 100), tight ? 30 : rout ? 6 : 18);
        for (let i = 0; i < clashes; i += 1) {
            lunge('you');
            lunge('them');
            await wait(325);
            if (!skip) {
                if (i === clashes - 1) sfx.crit(); else sfx.hit();
                flash();
                burst(16, { color: root.dataset.arena === 'water' ? '#d9ffff' : '#e6c08a' });
                shake(pit, i === clashes - 1 ? 1.4 : 0.8);
            }
            await wait(275);
        }
        await swinging;
        if (tight) await wait(420);
        if (result.end === 'draw') { finish('you', 'fall'); finish('them', 'fall'); }
        else {
            const winner = result.end === 'win' ? 'you' : 'them';
            finish(winner === 'you' ? 'them' : 'you', rout ? 'launch' : 'fall');
            sides[winner].classList.add('won');
            sides[winner].classList.toggle('tired', tight);
        }
        sfx.ko();
        shake(pit, 1.6);
        await wait(rout ? 480 : 340);
    }
    setMeter(result.percent);
    $('[data-meter]').classList.add(`g-${result.grade}`);
    stamp(result);
    if (result.grade === 'barely') {
        sfx.win();
        burst(70, { y: 32, spread: 420, size: 15 });
        shake(pit, 2);
    } else if (result.end === 'loss' || result.end === 'none') sfx.lose();
    else sfx.impact();
    verdict(result, mine, them, missed);
    sending = false;
}

function verdict(result, mine, them, missed) {
    root.dataset.phase = 'verdict';
    $('[data-cheer]').hidden = true;
    drawPips();
    const panel = $('[data-verdict]');
    panel.hidden = false;
    panel.className = `by-verdict g-${result.grade}`;
    $('[data-line]').innerHTML = `<b>+${result.points}</b> ${verdictLine(result, mine, them)}`;
    const beaten = result.end === 'win' && (!missed.length || result.probability <= missed[0].probability);
    $('[data-missed-title]').textContent = beaten ? 'Nothing gets closer than that. Runners-up:' : 'The closest wins you missed:';
    $('[data-missed]').innerHTML = missed.map(({ slug, percent, grade }) => {
        const animal = animals.get(slug);
        return `<li class="g-${grade}"><img src="${animal.i}" width="44" height="40" alt=""><span>${esc(animal.n)}<small>${percent}%</small></span></li>`;
    }).join('');
    const next = $('[data-next]');
    next.textContent = game.picks.length === ROUNDS ? 'See your score' : 'Next fight';
    next.focus({ preventScroll: true });
}

/* ---------------------------------------------------------------- the score */

function over({ replay = false } = {}) {
    clearInterval(ticking);
    show('over');
    toTop();
    root.dataset.arena = 'land';
    const score = total();
    const best = game.results.reduce((top, result, index) => (result.points > (game.results[top]?.points ?? 0) ? index : top), -1);
    $('[data-kind]').textContent = game.practice ? 'Extra round · not counted' : `Day ${game.day + 1}`;
    $('[data-title]').textContent = titleFor(score);
    $('[data-rows]').innerHTML = game.rounds.map((round, index) => {
        const result = game.results[index];
        const mine = animals.get(game.picks[index]);
        const them = animals.get(round.slug);
        const link = mine ? `/compare?${new URLSearchParams({ a: mine.s, b: them.s, arena: round.arena })}` : `/stats/${them.s}`;
        return `<li class="g-${result.grade}${index === best ? ' best' : ''}"><a href="${link}">${mine ? `<img src="${mine.i}" width="46" height="38" alt="">` : '<i class="by-none">⏰</i>'}<span>${mine ? esc(mine.n) : 'Nobody'} vs ${esc(them.n)}<small>${STAMPS[result.grade]}${mine ? ` · ${result.percent}%` : ''}</small></span><img src="${them.i}" width="46" height="38" alt=""><strong>${result.points}</strong></a></li>`;
    }).join('');
    const versus = $('[data-friend-result]');
    versus.hidden = friend === null || game.practice;
    versus.textContent = friend === null ? '' : score > friend ? `You beat your friend’s ${friend}!` : score === friend ? `Tied with your friend at ${friend}.` : `Your friend still wins with ${friend}.`;
    $('[data-status]').textContent = '';
    $('[data-copy]').hidden = true;
    $('[data-share]').hidden = game.practice;
    $('[data-again]').classList.toggle('btn-gold', game.practice);
    footer();
    const number = $('[data-total]');
    if (still || replay) number.textContent = score;
    else {
        const from = performance.now();
        const frame = (now) => {
            const t = Math.min(1, (now - from) / 900);
            number.textContent = Math.round(score * (1 - (1 - t) ** 3));
            if (t < 1) requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
        if (score >= 375) sfx.win(); else sfx.impact();
    }
    if (!replay) $('[data-title]').focus({ preventScroll: true });
}

function footer() {
    const days = streak(today, finishedOn);
    $('[data-streak]').textContent = `${days > 1 ? `${days} days in a row · ` : ''}New fights in ${untilNext(Date.now())}`;
}

function shareText() {
    const url = new URL('/barely', location.origin);
    url.searchParams.set('beat', String(total()));
    url.searchParams.set('day', String(game.day + 1));
    return { words: `BARELY day ${game.day + 1}: ${total()}/${MAX_SCORE}\n${squares(game.results)}\n“${titleFor(total())}”\nName an animal that wins, but only barely.`, url: url.href };
}
async function share() {
    const { words, url } = shareText();
    if (navigator.share && touch.matches) {
        try {
            await navigator.share({ text: words, url });
            measure('share', { method: 'native', content_type: 'barely' });
            return;
        } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try {
        await navigator.clipboard.writeText(`${words}\n${url}`);
        $('[data-status]').textContent = 'Copied. Paste it to a friend. Your picks stay secret.';
        measure('share', { method: 'copy', content_type: 'barely' });
    } catch {
        const field = $('[data-copy]');
        field.value = `${words}\n${url}`;
        field.hidden = false;
        field.select();
        $('[data-status]').textContent = 'Copy your score below.';
    }
}

/* ---------------------------------------------------------------- starting */

function begin(day, practice) {
    const saved = practice ? null : read(day);
    const rounds = deal(day, pools, practice ? 'practice' : 'daily');
    // A saved pick from an older version of the game that can't fight any more ends the saved run there.
    const kept = Array.isArray(saved?.picks) ? saved.picks.slice(0, ROUNDS) : [];
    const bad = kept.findIndex((slug, index) => slug !== null && !models[rounds[index].arena].has(slug));
    const picks = bad < 0 ? kept : kept.slice(0, bad);
    const startedAt = picks.length < ROUNDS && Number(saved?.startedAt) > 0 ? Math.min(Number(saved.startedAt), Date.now()) : null;
    game = { day, practice, rounds, picks, startedAt, results: picks.map((slug, index) => resultFor(slug, rounds[index])) };
}

function next() {
    if (game.picks.length < ROUNDS) return startRound();
    measure('puzzle_finish', { mode: game.practice ? 'practice' : friend === null ? 'daily' : 'friend', score: total() });
    over();
}

$('[data-play]').addEventListener('click', () => { sfx.go(); startRound(); });
$('[data-next]').addEventListener('click', () => { sfx.select(); next(); });
$('[data-share]').addEventListener('click', share);
$('[data-again]').addEventListener('click', () => { sfx.go(); begin(Math.floor(Math.random() * 100000), true); startRound(); });
$('[data-pick]').addEventListener('submit', (event) => {
    event.preventDefault();
    if (matches[active]) choose(matches[active].s, list.children[active]);
    else refuse(input);
});
input.addEventListener('input', suggest);
input.addEventListener('keydown', (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || !matches.length) return;
    event.preventDefault();
    active = (active + step + matches.length) % matches.length;
    highlight();
});
input.addEventListener('focus', () => { if (touch.matches) { root.classList.add('typing'); setTimeout(toTop, 60); } });
input.addEventListener('blur', () => root.classList.remove('typing'));
// Tapping an animal must not close the keyboard first, or the list would move from under the finger.
list.addEventListener('mousedown', (event) => event.preventDefault());
list.addEventListener('click', (event) => {
    const item = event.target.closest('li');
    if (item) choose(item.dataset.slug, item);
});
$('[data-panic]').addEventListener('mousedown', (event) => event.preventDefault());
$('[data-panic]').addEventListener('click', () => {
    const open = roster.filter((animal) => !blocked(animal));
    choose(open[Math.floor(Math.random() * open.length)].s);
});
pit.addEventListener('click', () => { if (root.dataset.phase === 'fight') { skip = true; hurry?.(); } });

loadAnimalIndex().then((loaded) => {
    if (!loaded.length) throw new Error('No animals');
    roster = loaded;
    animals = new Map(roster.map((animal) => [animal.s, animal]));
    for (const animal of roster) {
        for (const arena of ['land', 'water']) if (canFight(animal, arena)) models[arena].set(animal.s, toModel(animal));
    }
    begin(today, false);
    const played = game.picks.length;
    if (played === ROUNDS) return over({ replay: true });
    $('[data-day]').textContent = `Day ${today + 1}`;
    if (friend !== null) {
        const note = $('[data-friend]');
        note.textContent = `Your friend scored ${friend}${friendDay && friendDay !== today + 1 ? ` on day ${friendDay}` : ''}. Beat it.`;
        note.hidden = false;
    }
    const play = $('[data-play]');
    play.disabled = false;
    $('[data-play-text]').textContent = played || game.startedAt ? `Keep going: fight ${played + 1}` : 'Play';
}).catch(() => {
    $('[data-play-text]').textContent = 'Try again';
    const play = $('[data-play]');
    play.disabled = false;
    play.addEventListener('click', (event) => { event.stopImmediatePropagation(); location.reload(); }, { capture: true });
});

// A page left open past midnight UTC offers the new day instead of a countdown.
function checkDay() {
    if (root.dataset.phase !== 'over') return;
    if (dayNumber(Date.now()) === today) footer();
    else $('[data-streak]').innerHTML = '<a class="btn btn-gold" href="/barely">New fights are ready</a>';
}
document.addEventListener('visibilitychange', checkDay);
setInterval(checkDay, 30000);
