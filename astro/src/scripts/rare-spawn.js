// Rare Spawn (/rare-spawn; components/RareSpawn.astro): seven questions a day, the same for everybody, 25 seconds each, and as many rounds
// as somebody wants on /rare-spawn/unlimited. You type an animal, its photo comes, and the points climb from common to legendary
// (lib/rare.mjs). lib/rare-day.mjs has the day and what is kept on this device.
import plan from '../../../data/rare-days.json';
import { CODE } from '../lib/again.mjs';
import { dayNumber, untilNext } from '../lib/extreme-diff-day.mjs';
import { finished, finishedOn, keepBest, keepGame, newRound, numberOf, questionsOn, roundOf, savedGame } from '../lib/rare-day.mjs';
import { ASKS, KINDS, SECONDS, SIZE, bookOf, filesFor, judge, kindOf, lineFor, pointsOf, verdict } from '../lib/rare.mjs';
import { measure } from './analytics.js';
import { makeLeague } from './extreme-diff-league.js';
import { still } from './extreme-diff-show.js';
import { drawThree } from './daily-three.js';
import { makeRarePay } from './rare-pay.js';
import { sfx } from './sfx.js';
import { escapeHtml as esc, loadAnimalIndex, toast } from './site.js';

const box = document.querySelector('[data-rare]');
const $ = (name) => box.querySelector(`[data-${name}]`);
const views = [...box.querySelectorAll('[data-view]')];
const endless = 'endless' in box.dataset;
const text = $('text');
const files = new Map();
let ladders = {}; // the examples of every question
let credits = {}; // who took the photos
let today = dayNumber(Date.now());
let game; // { kind: 'day' or 'more' (with its code), questions, typed, picks: [{ name, looks, photo, points } or null] }
let dare = null; // what a friend got, from their link
let round = 0;
let clock = 0;
let drain = null;
let judging = false; // the names are on their way: the clock can't run out on somebody who was in time
const total = () => game.picks.reduce((sum, pick) => sum + (pick?.points || 0), 0);

const file = (name) => fetch(`/data/rare/${name}.json`).then((response) => { if (!response.ok) throw new Error(response.status); return response.json(); });
// The names that start like this, asked for as soon as somebody types. Two letters no animal starts with have no file.
function names(start) {
    if (!files.has(start)) {
        files.set(start, fetch(`/data/rare/names/${start}.json`).then((response) => {
            if (response.status === 404) return { animals: [], names: [] };
            if (!response.ok) throw new Error(response.status);
            return response.json();
        }).catch((error) => { files.delete(start); throw error; }));
    }
    return files.get(start);
}
const photo = (id) => `/images/rare/${id}.webp`;
const small = (id) => `/images/rare/s/${id}.webp`;
const again = (element, name) => { element.classList.remove(name); void element.offsetWidth; element.classList.add(name); };
function view(name) {
    box.dataset.phase = name;
    for (const one of views) one.hidden = one.dataset.view !== name;
    window.scrollTo(0, 0);
    document.querySelector('.screen')?.scrollTo(0, 0);
}

const tile = (pick) => `<li class="rs-${kindOf(pick?.points || 0).id}">${pick?.photo ? `<img src="${small(pick.photo)}" width="60" height="46" alt="" />` : ''}</li>`;
function ask() {
    const turn = game.typed.length;
    round++;
    judging = false;
    $('turn').textContent = `${turn + 1} of ${SIZE}`;
    $('ask').textContent = ASKS[game.questions[turn]][0];
    $('says').textContent = '';
    $('clock').textContent = SECONDS;
    $('clock').classList.remove('last');
    text.value = '';
    $('slots').innerHTML = game.questions.map((_, at) => (at < turn ? tile(game.picks[at]) : `<li${at === turn ? ' class="now"' : ''}></li>`)).join('');
    view('ask');
    text.focus({ preventScroll: true }); // inside the tap, so a phone brings its keyboard
    sfx.whoosh();
    const ends = performance.now() + SECONDS * 1000;
    drain = $('drain').animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: SECONDS * 1000, fill: 'forwards' });
    let shown = SECONDS;
    clock = setInterval(() => {
        const left = Math.max(0, Math.ceil((ends - performance.now()) / 1000));
        if (!left && !judging) { done(null); return; }
        if (left === shown) return;
        shown = left;
        $('clock').textContent = left;
        if (left <= 5) { again($('clock'), 'last'); if (left) sfx.heartbeat(); }
    }, 100);
}

function no(words) {
    $('says').textContent = words;
    again($('box'), 'no');
    sfx.error();
    text.select();
}
const NOT = { pig: 'No pigs in this one. Try another.', human: 'nice try.', unknown: 'We don’t know that one. Try another.' };
text.addEventListener('input', () => { for (const start of filesFor(text.value)) names(start).catch(() => {}); });
box.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const typed = text.value.trim();
    const starts = filesFor(typed);
    const mine = round;
    if (!starts.length || judging) return;
    const id = game.questions[game.typed.length];
    let got = null;
    judging = true; // what is sent before the time is up counts, also on a slow connection
    // A connection that dropped for a moment gets a second chance before anybody has to press again.
    for (let go = 0; go < 2 && !got; go += 1) {
        if (go) await new Promise((resolve) => setTimeout(resolve, 700));
        try { got = judge(id, typed, bookOf(...await Promise.all(starts.map(names)))); } catch { /* no connection */ }
    }
    if (mine !== round) return;
    judging = false;
    if (!got) no('No connection. Tap Go again.');
    else if (got.is !== 'yes') no(NOT[got.is] || ASKS[id][1]);
    else if (game.picks.some((pick) => pick?.name === got.name)) no('You had that one already.');
    else done(got, typed);
});

// got: { name, looks, photo, points }, or null when the time ran out
function done(got, typed = null) {
    clearInterval(clock);
    drain?.cancel();
    const mine = ++round;
    const points = got ? got.points : 0;
    if (!game.typed.length) measure('rare_start', { game: game.kind });
    game.typed.push(typed);
    game.picks.push(got && { name: got.name, looks: got.looks, photo: got.photo, points });
    if (game.kind === 'day') keepGame(today, game);
    text.blur();
    const card = $('card');
    card.classList.toggle('bare', !got?.photo);
    if (got?.photo) $('photo').src = photo(got.photo); else $('photo').removeAttribute('src');
    $('name').textContent = got ? got.name : '25 seconds, zero animals.';
    for (const part of ['line', 'looks', 'ladder', 'credit']) $(part).hidden = true;
    $('next').textContent = finished(game) ? 'See my score' : 'Next';
    $('next').closest('p').hidden = true;
    view('show');
    again(card, 'in');
    climb(points, mine).then(() => { if (mine === round) after(got); });
}

// The number runs up and slows down at the end. At every new kind the whole card changes color and takes a hit, each one harder.
function climb(points, mine) {
    const card = $('card');
    let stage = -1;
    const paint = (now) => {
        const next = KINDS.indexOf(kindOf(now));
        $('points').textContent = `+${now}`;
        if (next === stage) return;
        stage = next;
        card.className = card.className.replace(/ ?rs-(common|uncommon|rare|epic|legendary)/g, '');
        card.classList.add(`rs-${KINDS[next].id}`);
        $('kind').textContent = KINDS[next].name;
        [sfx.select, sfx.countdown, sfx.hit, sfx.crit, sfx.ko][next]();
        if (next) again(card, 'step');
    };
    if (still || !points) { paint(points); return Promise.resolve(); }
    const length = 450 + points * 14;
    const start = performance.now();
    return new Promise((resolve) => {
        const step = (time) => {
            if (mine !== round) { resolve(); return; }
            const part = Math.min(1, Math.max(0, time - start) / length);
            paint(Math.round(points * (1 - (1 - part) ** 2)));
            if (part < 1) requestAnimationFrame(step); else resolve();
        };
        requestAnimationFrame(step);
    });
}

function after(got) {
    const turn = game.typed.length - 1;
    $('line').textContent = got ? lineFor(kindOf(got.points).id, got.name, turn + today) : 'next one. type anything.';
    $('looks').innerHTML = got ? `<b>${got.looks.toLocaleString('en-US')}</b> look-ups on Wikipedia in November` : '';
    const steps = (ladders[game.questions[turn]] || []).map(([name, looks, image]) => ({ name, looks, photo: image, points: pointsOf(looks) })).filter(({ name }) => name !== got?.name);
    if (got) steps.push(got);
    steps.sort((a, b) => a.points - b.points || b.looks - a.looks);
    $('ladder').innerHTML = steps.map((step, place) => `<li class="rs-${kindOf(step.points).id}${step === got ? ' you' : ''}" style="--i:${place}">${step.photo ? `<img src="${small(step.photo)}" width="46" height="36" alt="" />` : '<span></span>'}<span>${step === got ? 'You: ' : ''}${esc(step.name)}</span><strong>+${step.points}</strong></li>`).join('');
    const credit = got?.photo && credits[got.photo];
    $('credit').innerHTML = credit ? `Photo: <a href="https://commons.wikimedia.org/wiki/${encodeURIComponent(credit[2].replace(/ /g, '_'))}" target="_blank" rel="noopener">${esc(credit[0])}</a>, ${esc(credit[1])}` : '';
    for (const part of ['line', 'looks', 'ladder', 'credit']) $(part).hidden = false;
    $('next').closest('p').hidden = false;
}

/* ---------------------------------------------------------------- the score */

const pay = makeRarePay({
    root: box,
    today: () => today,
    finishedOn,
    markSaved: (days) => { for (const day of days) keepGame(day, { ...savedGame(day), saved: true }); },
    // The account's own game for today takes the place of the one on this device.
    take({ day, typed, picks }) {
        keepGame(day, { typed, picks: picks.map((pick) => pick && { name: pick[0], points: pick[1], photo: pick[2] }), saved: true });
        if (game.kind === 'day' && ['start', 'end'].includes(box.dataset.phase)) open();
    }
});

// Friends who play this every day in one table. It is the same league as in Extreme Diff, with a table for each of the two games.
const KIND = Object.fromEntries(KINDS.map(({ id }) => [id[0], `rs-${id}`]));
let roster = new Map(); // the animals beside the names
const league = makeLeague({
    root: box,
    today: () => today,
    animalOf: (slug) => roster.get(slug),
    animalNamed: (name) => [...roster.values()].find(({ n }) => n === name),
    finished: () => { const mine = finishedOn(today); return mine && { ...mine, score: mine.points }; },
    game: {
        kind: 'rare', seen: 'rare', event: 'rare_league', home: '/rare-spawn', at: '/rare-spawn/',
        screens: ['start', 'end'],
        number: (day) => numberOf(day, plan) - 1,
        send: ({ day, typed }) => ({ day, typed }),
        grades: ({ kinds }) => kinds,
        looks: (kinds) => [...kinds].map((letter) => KIND[letter] || ''),
        invite: (name) => `Rare Spawn: name an animal nobody else thinks of. Seven questions a day, the same for all of us. Get into “${name}” and beat me.`,
        query: () => ''
    }
});
for (const sheet of box.querySelectorAll('dialog')) sheet.addEventListener('click', (event) => { if (event.target === sheet || event.target.closest('[data-close]')) sheet.close(); });

// fresh: they just finished it, so the number runs up
function end(fresh = false) {
    const mine = ++round;
    const sum = total();
    const day = game.kind === 'day';
    $('verdict').textContent = verdict(sum);
    $('tiles').innerHTML = game.picks.map((pick, place) => `<li class="rs-${kindOf(pick?.points || 0).id}" style="--i:${place}">${pick?.photo ? `<img src="${photo(pick.photo)}" width="160" height="145" alt="" />` : '<i></i>'}<b>${esc(pick?.name || 'Nothing')}</b><strong>+${pick?.points || 0}</strong></li>`).join('');
    box.querySelector('.rs-end').classList.toggle('rs-round', !day);
    $('more').classList.toggle('btn-gold', !day);
    if (!endless) $('today').hidden = day;
    $('dared').hidden = !dare || (day ? dare.day !== today : dare.code !== game.code);
    $('best').hidden = day;
    if (!day) {
        const { best, before } = keepBest(sum);
        $('best').textContent = sum > before && before ? 'Your best round so far.' : `Your best: ${best}`;
    }
    if (dare) $('dared').textContent = sum > dare.points ? `You beat your friend, ${sum} to ${dare.points}.` : sum === dare.points ? `The same as your friend: ${sum}.` : `Your friend had ${dare.points}.`;
    drawUntil();
    drawThree();
    view('end');
    $('total').textContent = sum;
    if (!day) pay.hide(); else if (!fresh || still) pay.show(false);
    league.over(day);
    if (!day) $('share').classList.remove('btn-gold'); // one gold button: seven more
    if (!fresh) return;
    measure('rare_finish', { points: sum, game: game.kind });
    sfx.win();
    if (sum >= 420) sfx.roar();
    if (still) return;
    $('total').textContent = 0;
    const start = performance.now();
    const step = (time) => {
        if (mine !== round) return;
        const part = Math.min(1, Math.max(0, time - start) / 900);
        $('total').textContent = Math.round(sum * (1 - (1 - part) ** 3));
        if (part < 1) requestAnimationFrame(step); else if (day) pay.show(true);
    };
    requestAnimationFrame(step);
}
function drawUntil() {
    $('until').hidden = game.kind !== 'day';
    if (endless) return;
    if (dayNumber(Date.now()) !== today && ['start', 'end'].includes(box.dataset.phase)) { open(); return; }
    $('until').textContent = `The next ${SIZE} come in ${untilNext(Date.now())}`;
}
setInterval(drawUntil, 20000);

const SIGNS = { common: '⬜', uncommon: '🟩', rare: '🟦', epic: '🟪', legendary: '🟨' };
$('share').addEventListener('click', async () => {
    const sum = total();
    const day = game.kind === 'day';
    const signs = game.picks.map((pick) => (pick ? SIGNS[kindOf(pick.points).id] : '⬛')).join('');
    const whole = { text: `Rare Spawn${day ? ` No. ${numberOf(today, plan)}` : ''}: ${sum} of ${SIZE * 100}\n${signs}\n${day ? 'Can you beat it?' : 'Same questions for you. Can you beat it?'}`, url: `${location.origin}/rare-spawn${day ? `#beat-${sum}-${today}` : `/unlimited#beat-${sum}-${game.code}`}` };
    measure('share', { content_type: day ? 'rare_spawn' : 'rare_spawn_more' });
    try { await navigator.share(whole); return; } catch (error) { if (error?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${whole.text}\n${whole.url}`); toast('Copied. Paste it to a friend.'); } catch { toast(whole.text); }
});

/* ---------------------------------------------------------------- which game */

// Seven more, as often as they like
const deal = (code = newRound(today, plan)) => { game = { kind: 'more', code, questions: roundOf(code, plan), typed: [], picks: [] }; };
const right = (points) => Number(points) > 0 && Number(points) <= SIZE * 100;
// /rare-spawn/unlimited: one round after the other. A friend's link has the code of theirs, so both get the same questions.
function openEndless() {
    const [, points, code] = new RegExp(`^#beat-(\\d{1,3})-(${CODE})$`).exec(location.hash) || [];
    dare = right(points) ? { points: Number(points), code } : null;
    deal(dare?.code);
    pay.hide();
    $('dare').hidden = !dare;
    if (dare) $('dare').textContent = `A friend got ${dare.points} with the same questions. Beat that.`;
    view('start');
}
function open() {
    today = dayNumber(Date.now());
    if (endless) { openEndless(); return; }
    const kept = savedGame(today);
    game = { kind: 'day', questions: questionsOn(today, plan), typed: [...kept.typed], picks: [...kept.picks] };
    const [, points, day] = /^#beat-(\d{1,3})-(\d{1,4})$/.exec(location.hash) || [];
    dare = right(points) ? { points: Number(points), day: Number(day) } : null;
    if (finished(game)) { end(); return; }
    pay.hide();
    $('dare').hidden = !dare;
    if (dare) $('dare').textContent = dare.day === today ? `A friend got ${dare.points} today. Beat that.` : `A friend got ${dare.points}. Beat that.`;
    $('play').textContent = game.typed.length ? `Go on with question ${game.typed.length + 1}` : `Play today’s ${SIZE}`;
    view('start');
    league.intro();
}
$('play').addEventListener('click', ask);
$('next').addEventListener('click', () => { if (finished(game)) end(true); else ask(); });
$('more').addEventListener('click', () => { deal(); ask(); });
if (!endless) $('today').addEventListener('click', open);
addEventListener('hashchange', open);
open();
for (const [name, keep] of [['ladders', (all) => { ladders = all; }], ['credits', (all) => { credits = all; }]]) file(name).then(keep).catch(() => {});
// (the tables and "Play with friends" need the animals' pictures, so they come a moment later)
loadAnimalIndex().then((all) => {
    if (!all.length) return;
    roster = new Map(all.map((animal) => [animal.s, animal]));
    if (box.dataset.phase === 'start') league.intro(); else if (box.dataset.phase === 'end') league.over(game.kind === 'day');
});
