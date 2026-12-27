// Common Spawn on a stream. The four inputs all go through the same per-board inbox.
import boards from '../../../data/boards.json';
import { commonReader, dealBoards, inbox, latecomer, makeBoard, question, standings } from '../lib/common-chat.mjs';
import { LOBBY, PHONE, owners, results, slugOf } from '../lib/common-room.mjs';
import { forgotten } from '../lib/common-spawn.mjs';
import { BOTS } from '../lib/extreme-chat.mjs';
import { qrSvg } from '../lib/qr.mjs';
import { wordsOf } from '../lib/rare-chat.mjs';
import { measure } from './analytics.js';
import { keepAwake } from './awake.js';
import { file, names, photo, small } from './rare-card.js';
import { hostRoom, openRoom, roomFromBefore } from './room-link.js';
import { sfx } from './sfx.js';
import { backFromTwitch, makeTwitch } from './twitch-chat.js';

const root = document.querySelector('[data-common-chat]');
const $ = (key) => root.querySelector(`[data-${key}]`);
const lines = [...$('lines').children];
const back = backFromTwitch();
const params = new URLSearchParams(location.search);
const auto = params.has('auto');
// ?auto&live is for YouTube: its picture runs seconds behind, and our program hands the chat over every few seconds.
// So the letters show from the start, no board is short, and an answer counts until the next board begins.
const live = auto && params.has('live');
const wanted = Number(params.get('seconds'));
const seconds = () => wanted >= 15 && wanted <= 120 ? Math.round(wanted) : Number(root.querySelector('[name="seconds"]:checked').value);
const rest = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const read = commonReader(names, boards, (id) => file(`traits/${id}`));
const awake = keepAwake(() => root.dataset.phase !== 'start');
const early = window.commonChat?.waiting || [];
let match, turn, room, channel, proceed, previous;
let state = 'off', note = '', lately = [], quiet = false, given = false;

function view(name, phase = name) {
    root.dataset.phase = phase;
    for (const node of root.querySelectorAll('[data-view]')) node.hidden = node.dataset.view !== name;
    document.body.classList.toggle('on-air', name !== 'start');
    window.scrollTo(0, 0);
    document.querySelector('.screen').scrollTo(0, 0);
    awake();
    fit();
}

// Measure in the actual headline font. Keep two lines for long animal names before shrinking.
function fitName(node) {
    if (!node.clientWidth) return;
    node.style.fontSize = '';
    node.classList.remove('two');
    if (node.scrollWidth > node.clientWidth) node.classList.add('two');
    if (node.scrollWidth > node.clientWidth) {
        const size = parseFloat(getComputedStyle(node).fontSize);
        const minimum = node.closest('[data-lines]') ? Math.min(15, size) : 0;
        node.style.fontSize = `${Math.max(minimum, size * (node.clientWidth - 1) / node.scrollWidth)}px`;
    }
}
function fit() {
    const ask = $('ask');
    if (ask.clientWidth) {
        ask.style.fontSize = '';
        const size = parseFloat(getComputedStyle(ask).fontSize);
        for (let n = size; n > size * .4 && (ask.scrollHeight > ask.clientHeight + 1 || ask.scrollWidth > ask.clientWidth); n -= 1) ask.style.fontSize = `${n - 1}px`;
    }
    for (const label of root.querySelectorAll('[data-animal]')) fitName(label);
    fitMessage();
}
new ResizeObserver(fit).observe($('lines'));
window.addEventListener('resize', fit);
document.fonts.ready.then(fit);
function picture(img, id, large = false) {
    img.hidden = !id;
    if (id) img.src = large ? photo(id) : small(id);
    else img.removeAttribute('src');
}
function flip(rank, [animal, id], claim) {
    const line = lines[rank - 1];
    line.removeAttribute('data-hint');
    line.className = claim ? 'found' : 'left';
    picture(line.querySelector('img'), id);
    const label = line.querySelector('[data-animal]');
    label.textContent = animal;
    line.querySelector('small').textContent = claim?.name || '';
    fitName(label);
    if (!claim) { sfx.tick(); return; }
    $('last').hidden = false;
    picture($('photo'), id, true);
    $('name').textContent = animal;
    $('by').textContent = claim.name;
    $('points').textContent = `+${claim.points}`;
    fitName($('name'));
    sfx.hit();
}
const how = () => auto || state === 'on' ? 'Type an animal in the chat' : room ? `animalbattlestats.com/join · ${room.code}` : 'Type an animal';
function message(words, name = '') {
    $('speaker').textContent = name;
    $('says').textContent = words;
    fitMessage();
}
function fitMessage() {
    const line = $('says').parentElement;
    line.style.fontSize = '';
    if (!line.clientWidth) return;
    const width = line.clientWidth - $('speaker').offsetWidth;
    if ($('says').scrollWidth > width) line.style.fontSize = `${parseFloat(getComputedStyle(line).fontSize) * (width - 1) / $('says').scrollWidth}px`;
}
let last = -Infinity, waiting, clear;
function react(name, words) {
    clearTimeout(waiting);
    const show = () => {
        last = Date.now();
        message(`: ${words}`, name);
        clearTimeout(clear);
        clear = setTimeout(() => message(how()), 4000);
    };
    const delay = last + 1200 - Date.now();
    if (delay > 0) waiting = setTimeout(show, delay);
    else show();
}

// A late line can still score, never replace an owner or interrupt the reveal with a refusal.
const late = () => live ? 0 : state === 'on' ? 3000 : room ? 1200 : 0;
function answer(person, name, text) {
    if (!turn || !live && Date.now() >= turn.ends + late() || !text.trim()) return;
    turn.pending = turn.deliver(person, name, text);
}
function heard({ person, login, name, text }) {
    if (BOTS.has(login?.toLowerCase())) return;
    if (turn) answer(person, name, text);
    else if (root.dataset.phase === 'start' && channel) $('linked').textContent = `${channel.name}’s chat is connected. ${name} just wrote something.`;
}
function external(name, words) {
    if (BOTS.has(String(name).trim().toLowerCase())) return;
    given = true;
    if (root.dataset.phase === 'start') { early.push([name, words]); return; }
    answer(`given:${name}`, String(name).trim() || 'Viewer', String(words));
}
window.rareChat = window.commonChat = external;

function ask(id) {
    const board = boards[id];
    const full = seconds();
    const duration = auto && quiet && !live ? Math.min(16, full) : full;
    const started = Date.now();
    const game = makeBoard(id, board, live);
    const mine = turn = { ends: started + duration * 1000, active: false };
    const judge = latecomer(read, boards, id, live && previous);
    previous = id;
    mine.deliver = inbox(judge, (person, name, got) => {
        if (turn !== mine || game.claims.length === 10) return;
        if (got.is === 'offline') {
            if (person === 'me') react(name, 'No connection. Try again.');
            return;
        }
        const delayed = Date.now() >= mine.ends;
        if (!mine.active && !delayed && ['yes', 'no', 'pig'].includes(got.is)) {
            mine.active = true;
            if (!mine.locked && duration !== full) {
                mine.ends = started + full * 1000;
                tell('vote', { seconds: full, left: mine.ends - Date.now() });
                hinted = false;
                for (const line of lines) line.removeAttribute('data-hint');
            }
        }
        if (got.before && !delayed && Date.now() - started < 20000) {
            react(name, `${got.before} was right, just too late.`);
            const last = match.games.at(-1); // somebody did think of it, so the end doesn't call it forgotten
            if (last) last.missed = last.missed.filter(({ row }) => row[0] !== got.before);
            return;
        }
        const result = game.say(person, name, got, delayed);
        if (typeof result === 'string') { if (result) react(name, result); return; }
        flip(result.rank, result.row, result);
        if (root.dataset.phase === 'won') lead(game);
        if (root.dataset.phase === 'over') { table(); fit(); }
    });
    $('ask').textContent = question(id, board);
    $('turn').textContent = `Board ${match.at + 1} of 3`;
    $('clock').textContent = duration;
    $('text').value = '';
    $('last').hidden = true;
    $('next').hidden = true;
    for (const line of lines) {
        line.className = '';
        line.removeAttribute('data-hint');
        line.querySelector('img').hidden = true;
        line.querySelector('[data-animal]').textContent = '';
        line.querySelector('small').textContent = '';
    }
    message(how());
    view('game', 'ask');
    tell('vote', { seconds: duration, left: duration * 1000 });
    if (!auto && matchMedia('(hover: hover)').matches) $('text').focus({ preventScroll: true });
    sfx.whoosh();
    let hinted = false;
    for (const args of early.splice(0)) external(...args);
    return new Promise((resolve) => {
        const timer = setInterval(async () => {
            const left = Math.max(0, Math.ceil((mine.ends - Date.now()) / 1000));
            if (String(left) !== $('clock').textContent) {
                $('clock').textContent = left;
                if (left && left <= 5) sfx.tick();
            }
            if (!hinted && (live || left <= (mine.ends - started) / 3000)) {
                hinted = true;
                lines.forEach((line, i) => {
                    if (!game.open.has(i + 1)) line.dataset.hint = board.top[i][0].slice(0, id.length === 1 ? 2 : 1);
                });
            }
            if (game.open.size < 10 && Date.now() < mine.ends + late()) return;
            clearInterval(timer);
            // A message already received may be waiting for its dictionary. Don't stall the show on a broken connection.
            if (mine.pending && game.open.size < 10) await Promise.race([mine.pending, rest(1200)]);
            if (!live) turn = null;
            quiet = !mine.active && !game.claims.length;
            clearTimeout(waiting);
            clearTimeout(clear);
            $('text').blur();
            resolve(game);
        }, 100);
    });
}

function lead(game) {
    const [winner] = standings(game.claims);
    if (winner) message(` ${winner.name === 'You' ? 'take' : 'takes'} the board with ${winner.points}`, winner.name);
    else message('Nobody got one. Your turn.');
    return winner;
}
async function reveal(game) {
    view('game', 'reveal');
    message(game.claims.length === 10 ? 'All ten found!' : 'Time’s up');
    tell('result', { used: owners(game.claims) });
    const missed = [];
    for (let rank = 10; rank; rank--) {
        if (game.open.has(rank)) continue;
        if (missed.length) await rest(rank <= 3 ? 700 : 450);
        const free = game.reveal(rank);
        if (!free) continue; // a late answer took the line while we waited
        flip(rank, free.row);
        missed.push(free);
    }
    match.games.push({ missed, claims: game.claims });
    if (lead(game)) sfx.win();
    root.dataset.phase = 'won';
    if (auto) await rest(live ? 7000 : 4000);
    else {
        $('next').textContent = match.at === 2 ? 'See who won' : 'Next board';
        $('next').hidden = false;
        await new Promise((resolve) => { proceed = resolve; });
        proceed = null;
    }
}
const from = () => state === 'on' ? 'twitch' : room ? 'room' : given || early.length ? 'given' : 'alone';
// Who found the most in all three boards. Drawn again when a late answer still lands.
function table() {
    const scores = standings(match.games.flatMap(({ claims }) => claims));
    const winner = scores[0];
    $('title').textContent = winner?.name || 'Nobody got one. Your turn.';
    $('wins').textContent = winner ? (winner.name === 'You' ? ' win' : ' wins') : '';
    $('best').replaceChildren(...scores.slice(0, 5).map(({ name, points, lines: count }, i) => {
        const row = document.createElement('li');
        for (const words of [i + 1, name, `${count} ${count === 1 ? 'line' : 'lines'}`, points]) {
            const cell = document.createElement('span');
            cell.textContent = words;
            row.append(cell);
        }
        return row;
    }));
    const [forgot] = forgotten(match.games.flatMap(({ missed, claims }) => missed.filter(({ row }) => !claims.some((claim) => claim.row === row))));
    $('forgot').hidden = !forgot;
    if (forgot) {
        picture($('forgot-photo'), forgot[1], true);
        $('forgot-name').textContent = forgot[0];
    }
    return scores;
}
async function play() {
    match = { number: 1 + Math.floor(Math.random() * 999999), ids: dealBoards(lately), at: 0, games: [] };
    lately = [...lately, ...match.ids].slice(-24);
    measure('common_chat_start', { chat: from(), auto });
    for (const [at, id] of match.ids.entries()) {
        match.at = at;
        await reveal(await ask(id));
    }
    const scores = table();
    tell('over', { people: scores.length }, results(scores));
    view('over');
    if (scores.length) {
        sfx.win();
        measure('common_chat_finish', { chat: from(), people: scores.length >= 50 ? '50+' : scores.length >= 10 ? '10-49' : '1-9' });
    }
}

// Rooms and Twitch share the lobby. Only the locally generated QR graphic is markup.
function tell(step, extra, each) {
    room?.link.tell({ match: match.number, step, round: match.at, slug: slugOf(match.ids[match.at]), ...extra }, each);
}
function host(opened) {
    const { code } = opened;
    room = { code, people: 0, link: hostRoom(opened, {
        onPeople(count) { room.people = count; lobby(); },
        onLine(on) { room.on = on; lobby(); },
        onEnd() { room = null; note = 'The room closed. Open a new one.'; lobby(); },
        onVotes(at, votes) {
            if (turn && at === match.at) for (const [person, name, slug] of votes) answer(PHONE + person, name, wordsOf(slug));
        }
    }) };
    room.link.tell({ step: 'wait', slug: LOBBY });
    $('qr').innerHTML = qrSvg(`${location.origin}/join?c=${code}`, 'Scan to join');
    $('code').textContent = code;
    lobby();
}
const RETURN = 'abs:twitch-for';
const twitch = root.dataset.twitch ? makeTwitch({
    clientId: root.dataset.twitch, page: `${location.origin}/vs-chat`, onMessage: heard,
    onState(next, now) { state = next; channel = now; lobby(); }
}) : null;
const notes = {
    connecting: 'Connecting to Twitch…', lost: 'Lost Twitch. Trying again…', ended: 'Twitch signed you out. Connect again.',
    no: 'Twitch wasn’t connected.', failed: 'Twitch didn’t answer. Try again.'
};
function lobby() {
    const on = state === 'on';
    $('connect').hidden = !twitch || on || state === 'connecting' || state === 'lost';
    $('leave').hidden = !twitch?.signedIn;
    $('open').hidden = Boolean(room);
    $('room').hidden = !room;
    $('example').hidden = Boolean(room);
    $('play').hidden = !room && !on;
    $('alone').hidden = on || Boolean(room);
    $('linked').textContent = on ? `${channel.name}’s chat is connected.` : '';
    $('note').textContent = notes[state] || note;
    if (room) $('inside').textContent = !room.on ? 'Connecting…' : room.people ? `${room.people} in the room` : 'Waiting for the first phone…';
}
$('connect').addEventListener('click', () => {
    try { sessionStorage.setItem(RETURN, location.pathname); } catch { /* Twitch reports unavailable storage */ }
    twitch.signIn().catch(() => { note = notes.failed; lobby(); });
});
$('leave').addEventListener('click', async () => { await twitch.leave(); state = 'off'; channel = null; lobby(); });
$('open').addEventListener('click', async () => {
    $('open').disabled = true;
    const opened = await openRoom();
    $('open').disabled = false;
    if (opened.error) { note = opened.error === 'spent' ? 'Rooms are full for today.' : opened.error; lobby(); return; }
    note = '';
    measure('common_chat_room');
    host(opened);
});
$('close').addEventListener('click', () => { room.link.close(); room = null; lobby(); });
$('mine').addEventListener('submit', (event) => {
    event.preventDefault();
    answer(channel?.id || 'me', channel?.name || 'You', $('text').value);
    $('text').value = '';
});
$('lock').addEventListener('click', () => {
    if (turn) { turn.locked = true; turn.ends = Math.min(turn.ends, Date.now()); }
});
$('next').addEventListener('click', () => proceed?.());
$('home').addEventListener('click', () => { room?.link.tell({ step: 'wait', slug: LOBBY }); view('start'); lobby(); });
for (const key of ['alone', 'play', 'more']) $(key).addEventListener('click', () => play());
$('auto').addEventListener('click', () => location.assign(`${location.pathname}?auto&seconds=${seconds()}`));

async function run() {
    root.classList.add('auto');
    dispatchEvent(new Event('pointerdown'));
    for (;;) {
        await play();
        await rest(6000);
        if (performance.now() > 6 * 3600000) { location.reload(); return; }
    }
}
const before = roomFromBefore();
if (before) host(before);
lobby();
twitch?.arrive(back).then((said) => {
    note = notes[said] || '';
    if (twitch.signedIn) twitch.connect();
    lobby();
});
if (auto) run().catch(() => setTimeout(() => location.reload(), 20000));

// Keep the credit list off the stream and load it only if someone opens it.
const credits = document.querySelector('[data-credits]');
credits.parentElement.addEventListener('toggle', async () => {
    if (!credits.parentElement.open || credits.childElementCount) return;
    try {
        const all = await file('credits');
        const photos = new Map(Object.values(boards).flatMap(({ top }) => top.map(([name, id]) => [id, name])));
        credits.replaceChildren();
        for (const [id, name] of photos) {
            if (!all[id]) continue;
            const [who, license, source] = all[id];
            const link = document.createElement('a');
            link.href = `https://commons.wikimedia.org/wiki/${encodeURIComponent(source.replace(/ /g, '_'))}`;
            link.textContent = who;
            const row = document.createElement('p');
            row.append(`${name}: `, link, `, ${license}`);
            credits.append(row);
        }
    } catch { credits.textContent = 'No connection. Open again to retry.'; }
});
