import { medal } from '../lib/prize.mjs';
// Runs Rare Spawn for a stream (components/RareChat.astro). Every question belongs to the whole chat: an animal is whoever's says it first,
// the rarest one is on the big card, and the next rarer one takes its place. The rules are in lib/rare-chat.mjs.
// Answers come from Twitch's chat (twitch-chat.js), from phones (room-link.js), from the box on this page, or from another program that has
// this page open: window.rareChat('kevin', 'goblin shark'), one call for each line somebody wrote.
// With /rare-spawn/chat?auto nobody has to be there: it asks one question after the other, for as long as it's open.
import plan from '../../../data/rare-days.json';
import { BOTS, makeBoard } from '../lib/extreme-chat.mjs';
import { qrSvg } from '../lib/qr.mjs';
import { dayNumber } from '../../../lib/game-day.mjs';
import { TALK } from '../lib/chat-talk.mjs';
import { chatJudge, LOBBY, dealAsks, makeHunt, makeReader, shareText, slugOf, wordsOf, wrong } from '../lib/rare-chat.mjs';
import { ASKS, SIZE, james, kindOf as grade, pointsOf as points } from '../lib/rare.mjs';
import { measure } from './analytics.js';
import { keepAwake } from './awake.js';
import { still } from './extreme-diff-show.js';
import { again, climb, file, names, photo, small, write } from './rare-card.js';
import { hostRoom, openRoom, roomFromBefore } from './room-link.js';
import { sfx, shake } from './sfx.js';
import { escapeHtml as esc } from './site.js';
import { backFromTwitch, makeTwitch } from './twitch-chat.js';
import { NAME, chatOpen } from '../lib/heard.mjs';
import { milesOf, STEPS, stepOf } from '../lib/rare-scale.mjs';

const root = document.querySelector('[data-rare-chat]');
const $ = (name) => root.querySelector(`[data-${name}]`);
// Keep a room on the host's rules, even if viewers are across midnight.
const miles = chatOpen(dayNumber());
const kindOf = miles ? stepOf : grade;
const pointsOf = miles ? milesOf : points;
if (miles) {
    $('chat-change')?.remove();
    for (const schema of document.querySelectorAll('script[type="application/ld+json"]')) {
        const rename = (_, text) => typeof text === 'string' ? text.replaceAll('Rare Spawn', NAME).replaceAll('points', 'miles') : text;
        schema.textContent = JSON.stringify(JSON.parse(schema.textContent, rename));
    }
    root.setAttribute('aria-label', NAME + ' for your chat');
    for (const el of root.querySelectorAll('h1, .rc-top b')) el.firstChild.textContent = NAME + ' ';
    for (const row of root.querySelectorAll('[data-looks]')) {
        const score = milesOf(Number(row.dataset.looks));
        row.className = 'rs-' + stepOf(score).id;
        row.querySelector('strong').textContent = '+' + score;
    }
    for (const el of document.querySelectorAll('.rs-more section p')) {
        el.textContent = el.textContent.replaceAll('Rare Spawn', NAME).replaceAll('points', 'miles');
    }
}
const fromTwitch = backFromTwitch(); // first, because it brings back the address somebody left from
const asked = new URLSearchParams(location.search);
const auto = asked.has('auto');
const friends = location.hash === '#friends'; // from Rare Spawn's last screen: the same room, for a few friends instead of a chat
const PACE = { alone: 16000, next: 9000, over: 16000 }; // how long things stay when nobody presses anything
const FRESH = 6 * 3600000; // then the page loads again between two rounds, for what changed on the site
const ROWS = 6;

let ladders = {}; // three examples for every question
let board = makeBoard(); // everybody's points in this round
let match = null; // { number, asks, at, claims: the winner of each question }
let turn = null; // the question that is open: { id, hunt, read, seconds, ends, closing, end() }
let lately = []; // the questions this page already had
let shown = null; // the claim on the big card
let company = false; // somebody answered the last question
let next = null; // what the button for the next question does

const rest = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const people = (count) => (count === 1 ? '1 person is playing' : `${count.toLocaleString('en-US')} people are playing`);
const YOU = 'You'; // the streamer, until Twitch says what their channel is called
const by = (name) => `by ${name === YOU ? 'you' : name}`;
const does = (name, verb, what = '') => `${name} ${verb}${name === YOU ? '' : 's'} ${what}`.trim();
function view(name, phase = name) {
    root.dataset.phase = phase;
    for (const one of root.querySelectorAll('[data-view]')) one.hidden = one.dataset.view !== name;
    document.body.classList.toggle('on-air', auto || name !== 'start'); // no header and no menu in a stream's picture
    if (name !== 'start') { window.scrollTo(0, 0); document.querySelector('.screen')?.scrollTo(0, 0); }
    stayAwake();
}
const stayAwake = keepAwake(() => auto || root.dataset.phase !== 'start');

/* ---------------------------------------------------------------- what the chat says */

const read = makeReader(names, miles ? chatJudge : undefined, undefined, TALK);
let heardBy = new Set();
// Somebody wrote something, wherever that was. Resolves with what became of it, for the box on this page.
async function answer(person, name, text) {
    const mine = turn;
    if (!mine) return null;
    // Fifty people write the same line: it is looked up once.
    const line = text.trim().toLowerCase();
    if (!mine.read.has(line)) mine.read.set(line, read(mine.id, text));
    let got;
    try { got = await mine.read.get(line); } catch { mine.read.delete(line); return { is: 'offline' }; }
    if (mine !== turn) return null; // the time ran out while its names were on the way
    if (got.is !== 'yes') {
        const joke = james(mine.id, text, new Map());
        if (joke) says(joke);
        return got;
    }
    const first = mine.hunt.ranking()[0];
    const { claim, by } = mine.hunt.say(person, name, got);
    if (claim && mine.hunt.ranking()[0] === claim) lead(claim, Boolean(first));
    else if (claim) sfx.tick();
    drawSoon();
    return { ...got, claim, by };
}
function heard({ person, login, name, text }) {
    if (BOTS.has(login)) return;
    if (turn) { answer(person, name, text); return; }
    if (root.dataset.phase !== 'start') return;
    heardBy.add(person);
    drawStart(name);
}
window.rareChat = (name, words) => heard({ person: `given:${name}`, name: String(name).slice(0, 40), text: String(words) });

/* ---------------------------------------------------------------- the screen of a question */

let quiet = 0;
function says(words) {
    $('says').textContent = words;
    root.classList.toggle('saying', Boolean(words));
    clearTimeout(quiet);
    if (words) quiet = setTimeout(() => says(''), 5000);
}
// The rarest animal so far, big, with whoever said it. pace: how fast its number climbs.
function lead(claim, taken = false, pace = .45) {
    shown = claim;
    const card = $('card');
    const { got, name } = claim;
    card.classList.remove('none');
    card.classList.toggle('bare', !got.photo);
    if (got.photo) $('photo').src = photo(got.photo); else $('photo').removeAttribute('src');
    write($('name'), got.name);
    $('by').textContent = by(name);
    again(card, 'in');
    if (taken) { sfx.impact(); if (got.points >= 70) shake(root, .6); }
    return climb({ card, steps: miles ? STEPS : undefined, unit: miles ? ' mi' : '', number: $('points'), kind: $('kind') }, got.points, () => shown === claim, pace);
}
let drawing = 0;
const drawSoon = () => { drawing ||= setTimeout(() => { drawing = 0; if (turn) drawList(); }, 120); };
const rows = new Map(); // animal -> its row
function row({ got, name, said }, extra = '') {
    const line = document.createElement('li');
    line.className = `rs-${kindOf(got.points).id}${extra}`;
    line.innerHTML = `${got.photo ? `<img src="${small(got.photo)}" width="60" height="46" alt="" />` : '<i></i>'}<span><b>${esc(got.name)}</b><small></small></span><strong>+${got.points}</strong>`;
    line.querySelector('small').textContent = said?.size > 1 ? `${name}, and ${said.size - 1} more` : name;
    return line;
}
function drawList() {
    const list = $('list');
    const ranking = turn.hunt.ranking();
    if (ranking.length) for (const hint of list.querySelectorAll('.hint')) hint.remove();
    const top = ranking.filter((claim) => claim !== shown).slice(0, ROWS);
    for (const [name, line] of rows) if (!top.some(({ got }) => got.name === name)) { line.remove(); rows.delete(name); }
    top.forEach((claim, at) => {
        const words = claim.said.size > 1 ? `${claim.name}, and ${claim.said.size - 1} more` : claim.name;
        let line = rows.get(claim.got.name);
        if (!line) rows.set(claim.got.name, line = row(claim));
        else if (line.querySelector('small').textContent !== words) line.querySelector('small').textContent = words;
        if (list.children[at] !== line) list.insertBefore(line, list.children[at] || null);
    });
    $('people').textContent = turn.hunt.people ? people(turn.hunt.people) : room?.people ? `${room.people} on their phone` : '';
}
const how = () => (twitchState === 'on' || auto ? 'Type an animal in the chat' : room && friends ? `Room ${room.code}` : room ? `Go to ${location.host}/join and type ${room.code}` : 'Type an animal');

/* ---------------------------------------------------------------- one question */

// How long the last answers can still be on their way when the time is up: a stream runs a few seconds behind, a phone hardly at all.
const late = () => (twitchState === 'on' ? 3000 : room ? 1200 : 0);
function ask(id, seconds) {
    const [words] = ASKS[id];
    shown = null;
    rows.clear();
    $('list').innerHTML = '<li class="hint">An animal belongs to whoever says it first.</li><li class="hint">The rarest one takes the round.</li>';
    $('ask').textContent = words;
    $('ask').parentElement.classList.toggle('long', words.length > 24);
    $('turn').textContent = `${match.at + 1} of ${SIZE}`;
    $('card').className = 'rs-card rc-card none';
    $('none').textContent = 'Nobody named one yet';
    $('how').textContent = how();
    $('people').textContent = room?.people ? `${room.people} on their phone` : '';
    says('');
    $('clock').classList.remove('last');
    $('clock').textContent = seconds;
    $('lock').hidden = false;
    $('next').hidden = true;
    $('text').value = '';
    view('game', 'ask');
    if (!auto && matchMedia('(hover: hover)').matches) $('text').focus({ preventScroll: true });
    sfx.whoosh();
    const drain = $('drain').animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: seconds * 1000, fill: 'forwards' });
    return new Promise((resolve) => {
        const started = Date.now();
        turn = { id, seconds, read: new Map(), hunt: makeHunt(), ends: started + seconds * 1000 };
        tellRoom('vote', { seconds, left: seconds * 1000 });
        let was = seconds;
        const ticking = setInterval(() => {
            const left = Math.max(0, Math.ceil((turn.ends - Date.now()) / 1000));
            // Nobody there at all: the show goes on with our own examples.
            if (auto && !company && !turn.hunt.people && Date.now() - started > PACE.alone) turn.ends = Date.now() - late();
            if (left !== was) {
                was = left;
                $('clock').textContent = left;
                if (left <= 5 && left) { again($('clock'), 'last'); sfx.heartbeat(); }
            }
            if (Date.now() < turn.ends + late()) return;
            clearInterval(ticking);
            drain.cancel();
            const { hunt } = turn;
            turn = null;
            company = hunt.people > 0;
            resolve(hunt);
        }, 100);
    });
}

// The time is up: the rarest one once more, with everything it has, and what was still free.
async function reveal(id, hunt) {
    const [winner, ...others] = hunt.ranking();
    const crowd = hunt.crowd();
    view('game', 'won');
    $('lock').hidden = true;
    says('');
    const said = new Set(hunt.ranking().map(({ got }) => got.name));
    const free = (ladders[id] || []).map(([name, looks, image]) => ({ got: { name, looks, photo: image, points: pointsOf(looks) }, name: 'nobody said it' })).filter(({ got }) => !said.has(got.name)).sort((a, b) => b.got.points - a.got.points);
    const best = winner?.got.points || 0;
    const list = [
        ...others.slice(0, winner ? 4 : 0).map((claim) => row(claim)),
        ...free.filter(({ got }) => !winner || got.points > best).slice(0, winner ? 2 : 3).map((claim) => row(claim, ' free'))
    ];
    $('list').replaceChildren(...list);
    $('how').textContent = winner ? does(winner.name, 'take', 'it') : 'Nobody named one';
    $('people').textContent = crowd ? `${crowd.said.size} of you said ${crowd.got.name.toLowerCase()}` : hunt.people ? people(hunt.people) : '';
    if (winner) {
        await lead(winner, false, 1);
        if (shown !== winner) return; // the next question didn't wait
        if (winner.got.points >= 50) { shake(root, winner.got.points / 100); sfx.roar(); } else sfx.win();
    } else sfx.lose();
}

/* ---------------------------------------------------------------- a round of seven */

const seconds = () => {
    const wanted = Number(asked.get('seconds'));
    return wanted >= 15 && wanted <= 120 ? Math.round(wanted) : Number(root.querySelector('[name="seconds"]:checked').value);
};
// The button for what comes next. For a moment it takes nothing: whoever was typing when the time ran out still presses Enter.
async function pressed() {
    await rest(500);
    $('next').focus({ preventScroll: true });
    await new Promise((resolve) => { next = resolve; });
    next = null;
}
const from = () => (twitchState === 'on' ? 'twitch' : room ? 'room' : heardBy.size ? 'given' : 'alone');
async function play() {
    if (!miles && chatOpen(dayNumber())) { location.reload(); return; }
    board = makeBoard();
    match = { number: 1 + Math.floor(Math.random() * 999999), asks: dealAsks(plan, lately), at: 0, claims: [] };
    lately = [...lately, ...match.asks].slice(-56);
    measure('rare_chat_start', { chat: from(), auto });
    sfx.go();
    for (; match.at < SIZE; match.at += 1) {
        const id = match.asks[match.at];
        const hunt = await ask(id, seconds());
        const [winner] = hunt.ranking();
        board.add(hunt.voters(), (points) => points);
        if (winner) match.claims.push(winner);
        const last = match.at === SIZE - 1;
        tellRoom('result', { best: winner?.person.startsWith(PHONE) ? { name: winner.name, slug: slugOf(id) } : null });
        $('next').textContent = last ? 'See who won' : 'Next question';
        $('next').hidden = auto;
        const shown = reveal(id, hunt);
        if (auto) { await shown; await rest(PACE.next); } else await pressed();
    }
    over();
}
function over() {
    const top = board.top(5);
    const everybody = board.all();
    const rarest = [...match.claims].sort((a, b) => b.got.points - a.got.points || a.got.looks - b.got.looks)[0];
    tellRoom('over', { top: top.filter(({ name }) => room && name), people: everybody.length }, everybody.filter(({ person }) => person.startsWith(PHONE)).map(({ person, points, place: rank }) => [person.slice(PHONE.length), points, rank]));
    $('title').textContent = top.length ? does(top[0].name, 'win') : 'Nobody played this time';
    $('best').innerHTML = top.map(({ name, points }, rank) => `<li style="--i:${rank}"><i>${medal(rank + 1)}</i><span>${esc(name)}</span><b>${points}</b></li>`).join('');
    $('rarest').hidden = !rarest;
    if (rarest) {
        const { got, name } = rarest;
        $('rarest').className = `rs-card rc-card rs-${kindOf(got.points).id}${got.photo ? '' : ' bare'}`;
        if (got.photo) $('rarest-photo').src = photo(got.photo); else $('rarest-photo').removeAttribute('src');
        write($('rarest-name'), got.name);
        $('rarest-by').textContent = by(name);
        $('rarest-points').textContent = `+${got.points}`;
    }
    $('status').textContent = '';
    view('over');
    if (top.length) { sfx.win(); sfx.roar(); measure('rare_chat_finish', { chat: from(), people: everybody.length >= 50 ? '50+' : everybody.length >= 10 ? '10-49' : '1-9' }); }
    match.share = shareText(top, rarest, miles ? NAME : 'Rare Spawn');
    if (!auto) $('title').focus({ preventScroll: true });
}

/* ---------------------------------------------------------------- the phones */

let room = null; // { code, people, on, link }
const PHONE = 'room:'; // so a phone and somebody on Twitch are never the same person
function hostIt({ code, key }) {
    const link = hostRoom({ code, key }, {
        onPeople(count) { room.people = count; drawStart(); if (turn) drawList(); },
        onVotes(at, votes) { if (turn && at === match.at) for (const [person, name, slug] of votes) answer(PHONE + person, name, wordsOf(slug)); },
        onLine(on) { room.on = on; drawStart(); },
        onEnd(why) { room = null; note = why === 'spent' ? NOTES.spent : why === 'moved' ? NOTES.moved : NOTES.shut; drawStart(); }
    });
    room = { code, people: 0, on: false, link };
    link.tell({ step: 'wait', slug: LOBBY });
    $('qr').innerHTML = qrSvg(`${location.origin}/join?c=${code}`, `QR code for ${location.host}/join, room ${code}`);
    $('code').textContent = code;
    note = '';
    drawStart();
}
function tellRoom(step, more = {}, each = null) {
    room?.link.tell({ match: match.number, step, round: Math.min(match.at, SIZE - 1), slug: slugOf((miles ? 'm-' : '') + match.asks[Math.min(match.at, SIZE - 1)]), ...more }, each);
}

/* ---------------------------------------------------------------- Twitch */

let twitchState = 'off';
let channel = null;
// Twitch only ever sends somebody back to /vs-chat. That page passes them on to whoever left this mark (pages/vs-chat.astro).
const RETURN = 'abs:twitch-for';
const twitch = root.dataset.twitch ? makeTwitch({
    clientId: root.dataset.twitch,
    page: `${location.origin}/vs-chat`,
    onMessage: heard,
    onState(state, now) { twitchState = state; channel = now; drawStart(); if (turn) $('how').textContent = how(); }
}) : null;
try { sessionStorage.removeItem(RETURN); } catch { /* storage is blocked, and signing in says so */ }

/* ---------------------------------------------------------------- the first screen */

const NOTES = {
    connecting: 'Connecting to Twitch…', lost: 'Lost Twitch for a moment. Trying again…', ended: 'Twitch signed you out. Connect again.',
    no: 'You said no on Twitch, so nothing is connected.', failed: 'Twitch didn’t answer. Try again.', moved: 'Your room is open in another tab.',
    shut: 'The room closed. Open a new one.', spent: 'We’re out of rooms for today. Twitch still works, and so does playing without a chat.', none: 'Rooms aren’t open right now.'
};
let note = '';
let opening = false;
function drawStart(name = '') {
    const on = twitchState === 'on';
    const ready = on || Boolean(room);
    $('connect').hidden = friends || !twitch || on || twitchState === 'connecting' || twitchState === 'lost';
    $('open').hidden = Boolean(room);
    $('open').disabled = opening;
    $('open').classList.toggle('btn-gold', !ready);
    $('play').hidden = !ready;
    $('alone').hidden = ready || friends;
    $('auto').hidden = friends;
    $('invite').hidden = !friends || !room;
    $('leave').hidden = !twitch?.signedIn;
    $('close').hidden = !room;
    $('room').hidden = !room;
    $('example').hidden = Boolean(room);
    if (room) $('inside').textContent = !room.on ? 'Connecting…' : room.people ? `${room.people} ${room.people === 1 ? 'person is' : 'people are'} in` : 'Waiting for the first phone…';
    $('linked').hidden = !on;
    if (on) $('linked').innerHTML = `<b>${esc(channel.name)}</b>’s chat is connected. ${name ? `<b>${esc(name)}</b> just wrote something, so it works.` : 'Ask somebody to write something.'}`;
    $('note').textContent = NOTES[twitchState] || note;
}

$('connect').addEventListener('click', () => {
    try { sessionStorage.setItem(RETURN, location.pathname); } catch { /* signIn() finds out as well */ }
    twitch.signIn().catch(() => { note = NOTES.failed; drawStart(); });
});
$('leave').addEventListener('click', async () => { await twitch.leave(); twitchState = 'off'; channel = null; heardBy = new Set(); drawStart(); });
$('open').addEventListener('click', async () => {
    opening = true;
    note = '';
    drawStart();
    const opened = await openRoom();
    opening = false;
    if (opened.error) { note = opened.error === 'spent' ? NOTES.spent : opened.error; drawStart(); return; }
    measure('rare_chat_room');
    hostIt(opened);
});
$('close').addEventListener('click', () => { room.link.close(); room = null; drawStart(); });
$('send').addEventListener('click', async () => {
    const [text, url] = ['Play ' + (miles ? NAME : 'Rare Spawn') + ' with me, live. Name an animal nobody else thinks of.', `${location.origin}/join?c=${room.code}`];
    measure('share', { content_type: 'rare_live' });
    if (matchMedia('(pointer: coarse)').matches) try { await navigator.share({ text, url }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); note = 'Copied. Paste it to your friends.'; } catch { note = url; }
    drawStart();
});
for (const button of ['play', 'alone', 'more']) $(button).addEventListener('click', () => play());
$('home').addEventListener('click', () => { view('start'); drawStart(); });
$('auto').addEventListener('click', () => location.assign(`${location.pathname}?auto&seconds=${seconds()}`));
$('lock').addEventListener('click', () => { if (turn) turn.ends = Math.min(turn.ends, Date.now()); });
$('next').addEventListener('click', () => { sfx.select(); next?.(); });
$('share').addEventListener('click', async () => {
    const words = `${match.share}\n${location.origin}/rare-spawn/chat`;
    try {
        await navigator.clipboard.writeText(words);
        $('status').textContent = 'Copied. Paste it anywhere.';
        measure('share', { method: 'copy', content_type: 'rare_chat' });
    } catch { $('status').textContent = words; }
});
$('mine').addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = $('text').value.trim();
    if (!text || !turn) return;
    const { id } = turn;
    const said = await answer('me', channel?.name || YOU, text);
    if (!said) return;
    const no = said.is === 'yes' ? '' : wrong(id, text, said);
    says(no || (said.claim ? `${said.name}: +${said.points}` : said.by.person === 'me' ? 'You had that one already.' : `${said.by.name} was first with that one.`));
    if (no) sfx.error();
    $('text').value = '';
});

/* ---------------------------------------------------------------- nobody at the keyboard */

async function byItself() {
    root.classList.add('auto');
    dispatchEvent(new Event('pointerdown')); // turns the sound on where a page may make some without a tap: in OBS
    for (;;) {
        await play();
        await rest(PACE.over);
        if (performance.now() > FRESH) location.reload();
    }
}

// The tab was loaded again, or the streamer comes from You vs. your chat: the room is still there, with everybody in it.
const before = roomFromBefore();
if (before) hostIt(before);
if (still) root.classList.add('still');
if (friends) {
    $('whom').textContent = 'with your friends';
    $('pitch').textContent = 'Open a room and send them the link. Everybody answers on their own phone, and the rarest animal takes the round.';
    $('small').textContent = 'You play along right here. Free, no sign-up, no music.';
}
drawStart();
const loaded = file('ladders').then((all) => { ladders = all; }).catch(() => { /* without it there are no examples at the end of a question */ });
if (twitch) twitch.arrive(fromTwitch).then((said) => {
    if (said === 'no' || said === 'failed') note = NOTES[said];
    if (twitch.signedIn) twitch.connect();
    drawStart();
});
if (auto) loaded.then(byItself).catch((error) => { console.error('[rare-chat]', error); setTimeout(() => location.reload(), 20000); });
