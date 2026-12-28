import { blocked, watch } from './check-field.js';
// Runs Don't Wake the Lion (components/LionGame.astro). In a party the room has the rules and the clock (edge/party-room.mjs), and this page
// shows what it says. For somebody alone the same rules run right here (lib/lion.mjs).
//
// One text field stays focused from "I'm in" to the end of the game, because an iPhone opens its keyboard only inside a tap. It's never hidden
// while somebody plays, and nothing on the stage takes the focus away from it.
import { gameLink } from './game-link.js';
import { LONG, biteOf, due, enter, makeJudge, newParty, ready, say, start, tick, view as standing } from '../lib/lion.mjs';
import { qrSvg } from '../lib/qr.mjs';
import { wrong } from '../lib/rare-chat.mjs';
import { ASKS, kindOf } from '../lib/rare.mjs';
import { CODE, LETTERS } from '../lib/room.mjs';
import { measure } from './analytics.js';
import { keepAwake } from './awake.js';
import { makeLionPay } from './lion-pay.js';
import { again, file, names, small, write } from './rare-card.js';
import { call, kept, letters } from './room-link.js';
import { buzz, load, play, sfx, shake } from './sfx.js';
import { escapeHtml as esc, toast } from './site.js';

const root = document.querySelector('[data-lion]');
const $ = (name) => root.querySelector(`[data-${name}]`);
const [stage, box, text] = ['stage', 'box', 'text'].map($);
const faces = JSON.parse($('faces').textContent);
const SEAT = 'abs:party'; // localStorage: { code, me, host }, so a reload comes back to the same seat
const BEST = 'abs:lion-best';
const ROAR = '/images/lion/roar.mp3';
const WHY = {
    gone: 'That party is over. Start a new one.', closed: 'That party is over. Start a new one.', full: 'That party is full. Eight is the most.',
    moved: 'You opened the party in another tab.', spent: 'We’re out of parties for today. You can still play alone.',
    down: 'No connection. Check your internet and try again.', odd: 'Something went wrong. Open the link again.'
};
// Has this browser ever kept anything of ours? Asked before this page writes anything of its own.
const fresh = (() => { try { return !Object.keys(localStorage).some((key) => key.startsWith('abs')); } catch { return true; } })();

let line = null; // the party's room, or the game of somebody alone: { say(message, answered), stop(), solo }
let s = null; // where the game stands
let me = null;
let code = '';
let host = false;
let ends = 0; // when the time is up, on this page's clock
let wants = false; // tapped "I'm in", and the room hasn't said so yet
let sent = -1; // the turn whose answer is on its way
let next = null; // typed ahead: { typed, name }, goes out when it's their turn
let dare = 0; // a friend's number
let second = -1;
const seen = new Map(); // photo -> animal, for the photographers' names at the end
const judge = makeJudge(names, 40);
const pay = makeLionPay(root);
const stayAwake = keepAwake(() => Boolean(line));

const who = (id) => s?.people.find((one) => one.id === id);
const called = (id) => (id === me ? 'You' : who(id)?.name || 'Somebody');
const playing = () => ['ready', 'turn', 'woke'].includes(s?.phase);
const yours = () => s?.phase === 'turn' && s.turn === me;
const listed = (list) => (list.length > 2 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list.join(' and '));

/* ---------------------------------------------------------------- the screen */

const place = () => root.dataset.at;
function show(name) {
    if (place() === name) return;
    root.dataset.at = name;
    for (const one of root.querySelectorAll('[data-view]')) one.hidden = one.dataset.view !== name;
    document.body.classList.toggle('on-air', name !== 'start');
    if (name !== 'stage') text.blur();
    if (name !== 'over') pay.hide();
    window.scrollTo(0, 0);
    document.querySelector('.screen')?.scrollTo(0, 0);
    fit();
    stayAwake();
}
// The stage covers what the keyboard leaves over.
const sight = window.visualViewport;
function fit() {
    if (sight?.scale > 1.05) return;
    stage.style.setProperty('--h', `${Math.round(sight?.height || innerHeight)}px`);
    stage.style.setProperty('--t', `${Math.round(sight?.offsetTop || 0)}px`);
}
for (const what of ['resize', 'scroll']) (sight || window).addEventListener(what, fit);
const note = (words) => { $('note').textContent = words; };
// What the field says while it's empty, right where people look when they type.
function hint(words, bad = false) {
    if (text.placeholder !== words) text.placeholder = words;
    box.style.setProperty('--long', words.length);
    box.classList.toggle('bad', bad);
    if (bad) $('says').textContent = words;
}
const hinted = () => box.classList.contains('bad');

function draw(before) {
    const mine = who(me);
    if (!mine) return;
    if (mine.ready || (mine.in && playing())) wants = false;
    const to = s.phase === 'over' && mine.in && !mine.ready && !wants ? 'over' : mine.ready || wants || (mine.in && playing()) ? 'stage' : 'door';
    if (before?.phase !== 'over' && s.phase === 'over' && mine.in) measure('lion_finish', { animals: mine.named, mode: line.solo ? 'alone' : 'party' });
    if (s.game !== before?.game && playing() && mine.in) measure('lion_start', { mode: line.solo ? 'alone' : 'party' });
    show(to);
    if (to === 'door') drawDoor(mine);
    else if (to === 'over') { if (before?.phase !== 'over' || !$('table').childElementCount) drawOver(mine); } else drawStage(before, mine);
}

/* ---------------------------------------------------------------- before the game */

const faceOf = ({ name, color }) => `<span class="lw-face" data-color="${color}"><img src="${faces[name]}" width="96" height="96" alt=""></span>`;
function drawDoor(mine) {
    $('mine').innerHTML = `${faceOf(mine)}<b>${esc(mine.name)}</b>`;
    const others = s.people.filter((one) => one.id !== me && one.on);
    $('here').innerHTML = others.map((one) => `<li class="${one.ready ? 'in' : ''}">${faceOf(one)}<b>${esc(one.name)}</b></li>`).join('');
    const words = playing() ? `They’re playing right now. You’re in from the next ${s.round < 2 ? 'question' : 'game'}.`
        : others.length ? `${listed(others.map(({ name }) => name))} ${others.length > 1 ? 'are' : 'is'} here.` : 'Nobody else is here yet.';
    $('door-note').textContent = words;
    // Until somebody is there, sending the link is what counts.
    $('in').classList.toggle('btn-gold', others.length > 0);
    $('send').classList.toggle('btn-gold', !others.length);
    $('door').classList.toggle('empty', !others.length);
}

/* ---------------------------------------------------------------- the game */

const seats = new Map(); // person -> their place in the row
function drawPeople(before) {
    const row = $('people');
    const here = s.people.filter((one) => (playing() ? one.in : one.on || one.ready));
    for (const [id, seat] of seats) if (!here.some((one) => one.id === id)) { seat.remove(); seats.delete(id); }
    for (const [at, one] of here.entries()) {
        let seat = seats.get(one.id);
        if (!seat) { seat = $('seat').content.firstElementChild.cloneNode(true); seats.set(one.id, seat); }
        if (row.children[at] !== seat) row.insertBefore(seat, row.children[at] || null);
        seat.querySelector('.lw-face').dataset.color = one.color;
        const img = seat.querySelector('img');
        if (img.getAttribute('src') !== faces[one.name]) img.src = faces[one.name];
        const label = seat.querySelector('b');
        label.textContent = one.id === me ? 'You' : one.name;
        label.style.setProperty('--long', label.textContent.length);
        const now = s.phase === 'turn' && s.turn === one.id;
        for (const [name, on] of Object.entries({ now, out: playing() && !one.lives, off: !one.on, waits: !playing() && !one.ready })) seat.classList.toggle(name, on);
        if (!now) seat.classList.remove('types');
        for (const [index, paw] of [...seat.querySelectorAll('svg')].entries()) paw.classList.toggle('gone', !playing() || index >= one.lives);
        const was = before?.people.find(({ id }) => id === one.id);
        if (playing() && was?.in && was.lives > one.lives) again(seat, 'hurt');
    }
}
function drawStage(before, mine) {
    const { phase, n } = s;
    const wait = !playing();
    const asked = !wait && (before?.game !== s.game || before.round !== s.round || !before.ask);
    const turned = phase === 'turn' && (before?.phase !== 'turn' || before.n !== n);
    stage.dataset.phase = wait ? 'wait' : phase;
    stage.classList.toggle('yours', yours());
    stage.classList.toggle('solo', Boolean(line?.solo));
    if (line?.solo) $('left').innerHTML = $('seat').content.querySelector('svg').outerHTML.repeat(mine.lives);
    drawPeople(before);
    if (wait) drawWait();
    else {
        $('wait').hidden = true;
        $('ask').textContent = ASKS[s.ask][0];
        $('whose').textContent = phase === 'ready' ? `${called(s.turn)} start${s.turn === me ? '' : 's'}` : line.solo ? `${mine.named} so far` : yours() ? 'Your turn' : `${called(s.turn)}’s turn`;
    }
    if (asked || (wait && before && !['lobby', 'over'].includes(before.phase))) {
        $('card').hidden = true;
        [text.value, next, sent] = ['', null, -1];
        box.classList.remove('sent', 'next');
        if (asked) again($('ask'), 'in');
    }
    // Somebody named one.
    if (phase === 'turn' && before?.round === s.round && before.game === s.game && s.count > before.count) pop(s.said.at(-1));
    // And maybe the one somebody else had ready.
    const lost = next && s.said.find(([name]) => name === next.name);
    if (lost) refuse('taken', lost[3]);
    $('woke').hidden = phase !== 'woke';
    if (phase === 'woke' && before?.phase !== 'woke') wake(before);
    drain();

    // Whoever can't type reads why instead.
    const types = wait || (mine.in && mine.lives > 0);
    box.hidden = !types;
    $('aside').hidden = types;
    if (!types) { $('aside').textContent = mine.in ? 'You’re out. Watch who wakes him next.' : `You’re in from the next ${s.round < 2 ? 'question' : 'game'}.`; return; }
    $('go').textContent = wait || yours() || line.solo ? 'Go' : 'Ready';
    if (turned) {
        sent = -1;
        box.classList.remove('sent');
        if (yours()) mineNow(lost); else if (!text.value && !lost) hint('get yours ready');
    } else if (wait && !hinted()) hint('warm up: type any animal');
    else if (asked) hint('think of one');
    else if (phase === 'woke') hint('next one in a moment');
}
function drawWait() {
    const missing = s.people.filter((one) => one.on && !one.ready && one.id !== me).map(({ name }) => name);
    const inside = s.people.filter((one) => one.ready).length;
    $('ask').textContent = s.left ? 'Here we go' : 'He’s asleep';
    $('whose').textContent = s.left ? 'Everybody’s in' : missing.length ? `Waiting for ${listed(missing)}` : 'Waiting for your friends';
    $('wait').hidden = Boolean(s.left);
    $('now').hidden = inside < 2;
}
// The fill of the text field is the clock, and everybody sees it.
function drain() {
    const bar = $('drain');
    for (const run of bar.getAnimations()) run.cancel();
    if (s.phase === 'turn') bar.animate([{ transform: `scaleX(${Math.min(1, s.left / s.time)})` }, { transform: 'scaleX(0)' }], { duration: Math.max(1, s.left), fill: 'forwards' });
}
// lost: the one they had ready was just said, and the field says so.
function mineNow(lost) {
    text.focus({ preventScroll: true });
    if (!line.solo || s.count === 0) { sfx.go(); buzz(35); }
    if (next) { text.value = next.typed; next = null; box.classList.remove('next'); send(); return; }
    if (!text.value && !lost) hint(document.activeElement === text ? line.solo && s.count ? 'another one' : 'your turn, type one' : 'tap here, it’s your turn');
}
function pop([name, points, id, by]) {
    const card = $('card');
    const kind = kindOf(points);
    card.className = `lw-card rs-${kind.id}${id ? '' : ' bare'}`;
    card.hidden = false;
    if (id) { $('photo').src = small(id); seen.set(id, name); }
    write($('name'), name);
    $('points').textContent = `+${points}`;
    $('by').innerHTML = by && who(by) ? faceOf(who(by)) : '';
    again(card, 'in');
    const bite = line.solo || !playing() ? 0 : biteOf(points);
    $('bite').textContent = bite ? `−${bite} s` : '';
    if (bite) again($('bite'), 'in');
    [sfx.select, sfx.hit, sfx.hit, sfx.crit, sfx.ko][biteOf(points)]();
    if (by === me) { text.value = ''; box.classList.remove('sent'); }
}
function wake() {
    const { id, hints } = s.woke;
    $('woke-who').textContent = `${called(id)} woke the lion!`;
    const { lives } = who(id) || { lives: 0 };
    $('woke-left').innerHTML = lives ? `<span>${$('seat').content.querySelector('svg').outerHTML.repeat(lives)}</span>${lives} ${lives === 1 ? 'life' : 'lives'} left` : id === me ? 'You’re out' : 'Out';
    $('hints').innerHTML = hints.map(([name, photo]) => `<li>${photo ? `<img src="${small(photo)}" width="320" height="240" alt="">` : ''}<b>${esc(name)}</b></li>`).join('');
    for (const [name, photo] of hints) if (photo) seen.set(photo, name);
    [text.value, next] = ['', null];
    box.classList.remove('sent', 'next');
    play(ROAR, 2.4);
    buzz(id === me ? [160, 60, 320] : [120]);
    for (const [at, hard] of [[0, 2.6], [330, 2], [660, 1.3]]) setTimeout(() => shake(stage, hard), at);
}
function beat() {
    if (!s || place() !== 'stage') return;
    const left = Math.max(0, ends - performance.now());
    const now = Math.ceil(left / 1000);
    const turn = s.phase === 'turn';
    const counts = turn || (!playing() && s.left);
    $('clock').textContent = counts ? now : '';
    const short = turn && left < Math.min(5000, s.time / 2);
    stage.classList.toggle('short', short);
    if (now !== second) {
        second = now;
        if (counts && now && (short || !turn)) (yours() ? sfx.countdown : sfx.select)();
    }
    // What is in the field when the time is up still counts.
    if (turn && !left && yours() && sent !== s.n && text.value.trim()) send();
}
setInterval(beat, 100);

/* ---------------------------------------------------------------- what somebody types */

function refuse(is, by) {
    if (is === 'contact') { box.classList.remove('sent'); blocked(text); return; }
    const typed = text.value.trim();
    [text.value, next] = ['', null];
    box.classList.remove('sent', 'next');
    hint(is === 'taken' ? `${called(by)} already said that.` : wrong(playing() ? s.ask : 'mammal', typed, { is }), true);
    again(box, 'no');
    sfx.error();
}
async function send() {
    const typed = text.value.trim().slice(0, LONG);
    if (!typed || !s || await blocked(text, typed)) return;
    if (!playing()) { warmUp(typed); return; }
    if (yours()) {
        if (sent === s.n) return;
        sent = s.n;
        box.classList.add('sent');
        line.say({ t: 'say', n: s.n, text: typed }, true);
        return;
    }
    if (s.phase === 'woke' || next) return;
    // Ready before their turn. Their own phone looks it up, so a wrong one costs nothing.
    const { game, round } = s;
    const got = await judge(s.ask, typed).catch(() => ({ is: 'yes' }));
    if (s?.game !== game || s.round !== round || text.value.trim() !== typed) return;
    if (yours()) { send(); return; }
    const had = s.said.find(([name]) => name === got.name);
    if (got.is !== 'yes' || had) { refuse(had ? 'taken' : got.is, had?.[3]); return; }
    next = { typed, name: got.name };
    box.classList.add('next');
    sfx.select();
}
// Any animal at all, while they wait for the others.
async function warmUp(typed) {
    const [first] = /[a-z]/.exec(typed.toLowerCase()) || [];
    const got = first ? await judge(first === 'x' ? 'hasx' : first, typed).catch(() => ({ is: 'offline' })) : { is: 'unknown' };
    if (playing() || place() !== 'stage') return;
    if (got.is !== 'yes') { refuse(got.is === 'no' ? 'unknown' : got.is); return; }
    text.value = '';
    hint('warm up: type any animal');
    pop([got.name, got.points, got.photo, me]);
}
function no({ n, is, by }) {
    if (sent === n) sent = -1;
    if (is === 'late') { box.classList.remove('sent'); return; }
    refuse(is, by);
    text.focus({ preventScroll: true });
}

watch(text);
box.addEventListener('submit', (event) => { event.preventDefault(); send(); });
let told = 0;
text.addEventListener('input', () => {
    if (next) { next = null; box.classList.remove('next'); }
    if (hinted()) box.classList.remove('bad');
    // The names are there before somebody is done typing.
    const start = text.value.trim();
    if (start.length > 2 && !line?.solo && !yours()) judge(playing() ? s.ask : 'mammal', start).catch(() => {});
    if (yours() && Date.now() - told > 1200) { told = Date.now(); line.say({ t: 'type' }); }
});
// A tap anywhere on the stage keeps the keyboard where it is.
stage.addEventListener('mousedown', (event) => { if (event.target !== text) event.preventDefault(); });
stage.addEventListener('click', (event) => { if (!event.target.closest('button') || event.target.closest('[data-go]')) text.focus({ preventScroll: true }); });

/* ---------------------------------------------------------------- after the game */

function drawOver(mine) {
    const solo = Boolean(line.solo);
    const played = s.people.filter((one) => one.in).sort((a, b) => a.place - b.place || b.points - a.points);
    const animals = (count) => `${count} ${count === 1 ? 'animal' : 'animals'}`;
    root.classList.toggle('solo', solo);
    $('won').textContent = solo ? animals(mine.named) : `${called(s.winner)} ${s.winner === me ? 'win' : 'wins'}!`;
    const best = solo ? Math.max(kept.get('localStorage', BEST) || 0, mine.named) : 0;
    if (solo) kept.set('localStorage', BEST, best);
    $('won-line').textContent = !solo ? 'The lion went back to sleep.'
        : dare ? (mine.named > dare ? `You beat your friend’s ${dare}.` : `Your friend named ${dare}.`) : mine.named === best ? 'That’s your best.' : `Your best is ${best}.`;
    $('table').innerHTML = played.map((one) => `<li class="${one.id === me ? 'me' : ''}">${solo ? '' : `<em>${one.place}</em>`}${faceOf(one)}<span><b>${esc(called(one.id))}</b><small>${animals(one.named)}${one.best ? `, rarest: ${esc(one.best[0])}` : ''}</small></span><strong>${one.points}</strong></li>`).join('');
    $('again-text').textContent = solo ? 'Go again' : 'Play again';
    $('share-text').textContent = solo ? `Dare a friend to beat ${mine.named}` : 'Tell your friends';
    $('party').hidden = !solo;
    $('credits').textContent = '';
    if (!solo) pay.show();
    gameLink($('won-line'), solo ? null : {
        game: 'lion', code: code + '-' + s.game, won: s.winner === me, points: mine.points
    }, { won: s.winner === me, points: mine.points });
    if (s.winner === me) sfx.win(); else sfx.whoosh();
    $('won').focus({ preventScroll: true });
}
$('photos').addEventListener('toggle', async ({ target }) => {
    if (!target.open || $('credits').textContent) return;
    const credits = await file('credits').catch(() => ({}));
    $('credits').innerHTML = [...seen].filter(([id]) => credits[id]).map(([id, name]) => `${esc(name)}: <a href="https://commons.wikimedia.org/wiki/${encodeURIComponent(credits[id][2].replace(/ /g, '_'))}" target="_blank" rel="noopener">${esc(credits[id][0])}</a>, ${esc(credits[id][1])}`).join('. ') || 'None this time';
});

/* ---------------------------------------------------------------- a party */

function hear(said) {
    if (said.t === 'you') me = said.id;
    else if (said.t === 'now') { const before = s; s = said.s; ends = performance.now() + s.left; draw(before); } else if (said.t === 'no') no(said);
    else if (said.t === 'pay') pay.bring(said.token);
    else if (said.t === 'miss') { const seat = seats.get(said.id); if (seat) again(seat, 'missed'); }
    else if (said.t === 'dots') {
        const seat = seats.get(said.id);
        seat?.classList.add('types');
        clearTimeout(seat?.timer);
        if (seat) seat.timer = setTimeout(() => seat.classList.remove('types'), 2000);
    }
}
function leave(why = '') {
    line?.stop();
    [line, s, me, code, wants, dare] = [null, null, null, '', false, 0];
    for (const seat of seats.values()) seat.remove();
    seats.clear();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    show('start');
    note(why);
}
function join(to, mine = false) {
    line?.stop();
    const seat = kept.get('localStorage', SEAT);
    const same = seat?.code === to && LETTERS.test(seat.me);
    const secret = same ? seat.me : letters();
    [code, host, s, me] = [to, mine || Boolean(same && seat.host), null, null];
    kept.set('localStorage', SEAT, { code, me: secret, host });
    if (location.hash !== `#${code}`) history.replaceState(null, '', `#${code}`);
    $('code').textContent = code;
    $('qr').innerHTML = host ? qrSvg(`https://animalbattlestats.com/lion#${code}`, 'Scan this to join the party') : '';
    $('by-code').hidden = !host;
    note('Opening the party…');
    line = call({
        path: '/api/party', code, hello: { t: 'in', me: secret, fresh, ...(navigator.webdriver && { robot: true }) }, onMessage: hear,
        onLine(on) { root.classList.toggle('offline', !on); if (!on && s) sent = -1; },
        onEnd: (why) => { line = null; leave(WHY[why] || WHY.odd); }
    });
    stayAwake();
}
$('open').addEventListener('click', async ({ currentTarget: button }) => {
    button.disabled = true;
    note('Opening the party…');
    let body = {};
    try { body = await (await fetch('/api/party', { method: 'POST' })).json(); } catch { /* said below */ }
    button.disabled = false;
    if (!CODE.test(body.code)) { note(body.spent ? WHY.spent : body.error || WHY.down); return; }
    measure('lion_open');
    join(String(body.code), true);
});
$('knock').addEventListener('submit', (event) => {
    event.preventDefault();
    const typed = $('code-in').value.replace(/\D/g, '');
    if (CODE.test(typed)) join(typed); else note('A code has five numbers.');
});
function getIn() {
    if (!line) return;
    if (line.solo) { alone(); return; }
    wants = true;
    line.say({ t: 'ready', on: true }, true);
    load(ROAR);
    show('stage');
    if (s) drawStage(null, who(me));
    text.focus({ preventScroll: true });
}
$('in').addEventListener('click', getIn);
$('again').addEventListener('click', getIn);
$('other').addEventListener('click', () => line?.say({ t: 'other' }, true));
$('now').addEventListener('click', () => line?.say({ t: 'start' }, true));
for (const button of root.querySelectorAll('[data-leave]')) button.addEventListener('click', () => leave());
$('party').addEventListener('click', () => { leave(); $('open').click(); });

async function pass(words, address, kind) {
    measure('share', { content_type: kind });
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ title: 'Don’t Wake the Lion', text: words, url: address }); return; } catch (error) { if (error.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(`${words} ${address}`); toast('Copied. Now send it to them.'); } catch { toast(address); }
}
const here = `${location.origin}${location.pathname}`;
for (const button of root.querySelectorAll('[data-send], [data-send-more]')) button.addEventListener('click', () => pass('Don’t wake the lion. Get in here:', `${here}#${code}`, 'lion'));
$('share').addEventListener('click', () => {
    const mine = who(me);
    if (line.solo) pass(`I named ${mine.named} animals before the lion had enough. Beat that:`, `${here}#beat-${mine.named}`, 'lion_alone');
    else pass(s.winner === me ? `I didn’t wake the lion. ${mine.named} animals, ${mine.points} points.` : `${who(s.winner)?.name || 'Somebody'} didn’t wake the lion. I did.`, here, 'lion_result');
});

/* ---------------------------------------------------------------- alone */

let known = {};
function alone() {
    line?.stop();
    const party = newParty(true);
    let timer = 0;
    let judging = false;
    const tell = () => {
        clearTimeout(timer);
        const at = due(party);
        if (at) timer = setTimeout(ring, Math.max(0, at - Date.now()));
        hear({ t: 'now', s: standing(party, Date.now()) });
    };
    function ring() {
        if (judging) { timer = setTimeout(ring, 60); return; }
        tick(party, Date.now(), known);
        tell();
    }
    [me, s, host, code] = ['me', null, false, ''];
    enter(party, me, Date.now());
    ready(party, me, true, Date.now());
    start(party, Date.now());
    line = {
        solo: true,
        stop: () => clearTimeout(timer),
        async say({ t, n, text: typed }) {
            if (t !== 'say') return;
            judging = true;
            const got = await judge(party.ask, typed).catch(() => ({ is: 'offline' }));
            judging = false;
            const is = say(party, me, n, got, Date.now());
            if (is === 'yes') tell(); else hear({ t: 'no', n, is: is === 'no' ? got.is : is, by: me });
        }
    };
    load(ROAR);
    import('../../../data/lion.json').then((data) => { known = data.default; }).catch(() => {});
    show('stage');
    tell();
    text.focus({ preventScroll: true });
}
$('alone').addEventListener('click', alone);

function arrive() {
    const [, party, friend] = /^#(?:(\d{5})|beat-(\d{1,3}))$/.exec(location.hash) || [];
    if (party && CODE.test(party) && party !== code) join(party);
    if (friend && !line) {
        dare = Number(friend);
        $('pitch').textContent = `Your friend named ${dare} animals before the lion had enough. Can you beat that?`;
        $('alone').classList.add('btn-gold');
        $('alone').textContent = `Beat ${dare}`;
        $('open').classList.remove('btn-gold');
        $('open').closest('p').before($('alone').closest('p'));
    }
}
window.addEventListener('hashchange', arrive);
arrive();
