// Runs You vs. your chat (components/ExtremeChat.astro). Each round the chat has its turn, then the streamer,
// then both animals fight the same opponent and the closer win takes the round. The rules are in
// lib/extreme-chat.mjs. Chat answers in Twitch's chat (twitch-chat.js), on its phones (room-link.js), or the streamer
// types in what it says. The arena and the answer box: extreme-diff-arena.js and extreme-diff-picker.js.
// With /vs-chat?auto nobody has to be there at all: see "nobody at the keyboard" at the end. With /vs-chat?solo one
// person plays alone, and the computer has the chat's corner. `&go` starts at once (pages/games-like-krillion).
import engineModule from '../../../js/battle-engine.js';
import pools from '../../../data/extreme-diff-fighters.json';
import { LABELS, NOBODY, dayNumber, canFight, fight, closest, leftOut } from '../lib/extreme-diff.mjs';
import { WINS, YOUR_SECONDS, COMPUTER_SECONDS, dealForChat, makeFinder, makeTally, makeBoard, bestVoter, roundWinner, score, lineFor, whyText, shareText, computerPicks, computerAlone, NEVER_OURS } from '../lib/extreme-chat.mjs';
import { setFrom, dealSet, secretOn } from '../lib/extreme-sets.mjs';
import { say, named, guest, one, heavy, whenBack, tongue } from '../lib/tongue.mjs';
import { qrSvg } from '../lib/qr.mjs';
import { makeArena, drawClock } from './extreme-diff-arena.js';
import { makePicker } from './extreme-diff-picker.js';
import { keepAwake } from './awake.js';
import { learn, translate, chooser } from './tongue.js';
import { still } from './extreme-diff-show.js';
import { makeTwitch, backFromTwitch } from './twitch-chat.js';
import { openRoom, roomFromBefore, hostRoom, kept } from './room-link.js';
import { toModel } from './fighter.js';
import { loadAnimalIndex, escapeHtml as esc } from './site.js';
import { measure } from './analytics.js';
import { sfx } from './sfx.js';

const engine = engineModule || globalThis.ABSBattleEngine;
const root = document.querySelector('[data-extreme-chat]');
const $ = (selector) => root.querySelector(selector);
const all = (selector) => root.querySelectorAll(selector);
const arena = makeArena(root);
const { show, crowd, wait, setFighter, setSizes, faceOff, brawl } = arena;
const fromTwitch = backFromTwitch(); // first, because it brings back the address the streamer left from
const asked = new URLSearchParams(location.search);
const auto = asked.has('auto'); // the computer has the streamer's seat
const solo = !auto && asked.has('solo'); // the computer has the chat's
const byComputer = (side) => (side === 'you' ? auto : solo);
let made = setFrom(location.hash); // a theme for the first fights, and maybe the streamer's name (lib/extreme-sets.mjs)
const met = new Set(); // the theme's opponents that already had their fight

// The match so far stays in this tab, so a reload in the middle of it goes on where it was. It is kept at every step:
// `now` has who is already sent in this round. Nobody comes back to one that is hours old, or has other opponents.
const MATCH = 'abs:match'; // sessionStorage
const KIND = auto ? 'auto' : solo ? 'solo' : 'chat';
let unfinished = (() => {
    const saved = kept.get('sessionStorage', MATCH);
    return saved?.kind === KIND && saved.set === (made?.key || '') && Date.now() - saved.kept < 6 * 3600000 ? saved : null;
})();
function keepMatch() {
    const { used, board, played, voters, ...rest } = match;
    kept.set('sessionStorage', MATCH, {
        ...rest, kind: KIND, set: made?.key || '', kept: Date.now(), won: score(played), met: [...met],
        used: [...used], players: board.entries(), picks: played.map(({ picks }) => picks), voters: 'chat' in match.now ? voters : null
    });
}
const fought = (round, picks, you = resultFor(picks.you, round), chat = resultFor(picks.chat, round)) => ({ round, picks, you, chat, winner: roundWinner(you, chat) });
function fromBefore({ used, players, picks, met: seen, ...rest }) {
    for (const slug of seen) met.add(slug);
    return { ...rest, used: new Map(used), board: makeBoard(players), played: picks.map((pair, index) => fought(rest.rounds[index], pair)) };
}

// Programs that answer in chat. They have no opinion about animals.
const BOTS = new Set(['nightbot', 'streamelements', 'streamlabs', 'moobot', 'fossabot', 'wizebot', 'sery_bot', 'soundalerts', 'botrixoficial', 'pokemoncommunitygame', 'own3d', 'tangiabot', 'kofistreambot', 'blerp']);

let roster = [];
let animals = new Map();
const models = { land: new Map(), water: new Map() };
let find = () => null;
let match = null; // { seed, typed, seconds, rounds, at, used: slug -> side, board, played: [{ round, picks, you, chat, winner }], now: { chat, you } }
let turn = null; // whose turn it is: { side, round, seconds, ends, tally, votes, closing, finish(slug) }
let ticking = 0;

/* ---------------------------------------------------------------- small helpers */

const thumb = (animal, width, height) => `<img src="${animal.i}" width="${width}" height="${height}" alt="">`;
const resultFor = (slug, { slug: opponent, arena }) => (slug ? fight(engine, models[arena].get(slug), models[arena].get(opponent), arena) : NOBODY);

function screen(name, phase = name) {
    for (const node of all('[data-screen]')) node.hidden = node.dataset.screen !== name;
    root.dataset.phase = phase;
}
const panel = (name) => { for (const part of ['votes', 'pick', 'duel']) $(`[data-${part}]`).hidden = part !== name; };
// Who is playing against the chat. Without a name the screen says "You".
let channel = null;
const called = () => (auto ? say('The computer') : match?.typed === false && channel ? channel.name : (!solo && made?.name) || '');
const streamer = () => called() || say('You');
const rival = () => say(solo ? 'The computer' : 'Chat');

function drawScore() {
    const now = score(match.played);
    $('[data-name]').textContent = streamer();
    for (const side of ['you', 'chat']) {
        const number = $(`[data-won="${side}"]`);
        number.classList.toggle('up', number.textContent !== String(now[side]) && now[side] > 0);
        number.textContent = now[side];
        [...$(`[data-dots="${side}"]`).children].forEach((dot, index) => dot.classList.toggle('on', side === 'you' ? index >= $(`[data-dots="you"]`).children.length - now.you : index < now.chat));
    }
}

/* ---------------------------------------------------------------- a turn */

// Why an animal can't enter this fight, or nothing when it can.
function blocked(slug) {
    const { round } = turn;
    if (slug === round.slug) return say('That’s who it has to beat');
    if (match.used.get(slug) === 'chat') return say(solo ? 'The computer already used it' : 'Chat already used it');
    if (match.used.has(slug)) return called() ? say('{who} already used it', { who: called() }) : say('You already used it');
    if (!models[round.arena].has(slug)) return say(round.arena === 'water' ? 'Can’t fight underwater' : 'Can’t fight on land');
    return '';
}

// One side's turn. Resolves with the animal it sends in, or null when nobody was named. `byHand`: the streamer types it.
function take(side, round, seconds, byHand) {
    const them = animals.get(round.slug);
    arena.calm();
    root.dataset.turn = side;
    root.dataset.arena = round.arena;
    screen('game', 'pick');
    stayAwake();
    faceOff(null, them);
    $('[data-who]').textContent = side === 'chat' ? say(solo ? 'Computer' : 'Chat') : streamer();
    $('[data-aim]').textContent = say('Finish here');
    $('[data-goal]').style.width = '';
    $('[data-react]').replaceChildren();
    const who = side === 'chat' ? rival() : called() || say('Your turn');
    $('[data-ask]').innerHTML = say(`<em>{who}</em>: who barely beats {them}${round.arena === 'water' ? ' underwater' : ''}?`, { who: esc(who), them: round.say ? `<b>${esc(round.say)}</b>` : one(esc(them.n), 'b') });
    drawScore();
    picker.toTop();
    return new Promise((resolve) => {
        const tally = side === 'chat' && !byHand ? makeTally(blocked, round.slug) : null;
        turn = {
            side, round, seconds,
            ends: Date.now() + seconds * 1000,
            tally, // every answer that comes in. Viewers get their own points for theirs, whoever decides
            votes: tally, // the same answers, for as long as they decide what chat sends
            finish(slug) {
                clearInterval(ticking);
                clearTimeout(drawing);
                drawing = 0;
                picker.close();
                if (tally) match.voters = tally.voters();
                turn = null;
                resolve(slug);
            }
        };
        if (tally) askChat(); else askHere();
        if (byComputer(side)) computerPlays();
        if (tally) tellRoom('vote', { seconds, left: seconds * 1000 });
        for (const [asked, votes] of early.splice(0)) fromPhones(asked, votes);
        clearInterval(ticking);
        ticking = setInterval(tick, 200);
        tick();
        if (side === 'chat') show.enter('them');
    });
}

// How long the last answers can still be on their way when the clock says 0. A stream runs a few seconds behind,
// a phone in the room hardly at all.
const late = () => (twitchState === 'on' ? 4000 : room ? 1500 : 0);
// The room went on taking answers while this page had lost it. They come in with the line, so it waits for that.
// Not for a room that has been gone for a minute: the match goes on.
const missing = () => Boolean(room?.people) && turn.closing === undefined && (room.on ? Date.now() - room.since < 1200 : Date.now() - room.since < 60000 && Date.now() - turn.ends < 40000);
function tick() {
    const left = Math.max(0, turn.ends - Date.now());
    drawClock($('[data-clock]'), left, turn.seconds);
    if (auto) hurryChat(left);
    if (left > 0) return;
    if (!turn.votes) turn.finish(picker.typed);
    else if (Date.now() - turn.ends >= (turn.closing ?? late()) && !missing()) lockIn();
    else $('[data-lock]').textContent = say('Last ones in…');
}

/* ---------------------------------------------------------------- the chat answers */

// What viewers have to do, on the screen for as long as they can do it.
const how = () => say(!room ? 'Type an animal in chat' : twitchState === 'on' ? 'Type an animal in chat, or answer on your phone' : 'Answer on your phone');
function askChat() {
    panel('votes');
    rows.clear();
    const alone = auto && !chatAnswers(); // the people line says why nobody can answer
    $('[data-tally]').innerHTML = `<li class="vc-none">${alone ? say('Right now the computer picks for chat too') : room && twitchState !== 'on' ? `<span>${say('Go to <b>{site}/join</b> and type <b>{code}</b>', { site: esc(location.host), code: room.code })}</span>` : how()}</li>`;
    $('[data-how]').textContent = alone ? '' : how();
    $('[data-people]').textContent = '';
    $('[data-away]').textContent = '';
    $('[data-lock]').textContent = say('Lock it in');
    $('[data-lock]').disabled = true;
    drawVotes();
}
function lockIn() {
    match.top = turn.votes.ranking()[0] || null;
    match.random = auto && !match.top; // the show goes on without anybody
    turn.finish(match.top?.slug || (match.random ? anyAnimal() : null));
}
// The streamer has seen enough. What the phones have just sent still counts.
function lockEarly() {
    if (!turn?.votes?.people || turn.closing !== undefined) return;
    turn.ends = Math.min(turn.ends, Date.now());
    turn.closing = room ? 800 : 0;
    tellRoom('vote', { seconds: turn.seconds, left: 0 });
    tick();
}

// Every chat message comes through here, whatever is on screen.
let posted = 0;
let visited = false; // somebody other than the streamer has written in the chat
function heard({ person, login, name, text, streamer: own }) {
    if (BOTS.has(login)) return;
    visited ||= !own;
    // The streamer has their own turn. What they write in chat counts while they try the game out: on the start screen,
    // as long as nobody else has written, and whenever the computer plays for them.
    if (own && visited && !auto && root.dataset.phase !== 'intro') return;
    if (!turn?.tally && root.dataset.phase !== 'intro') return; // nobody asked
    const said = find(text);
    if (!said) return;
    if (turn?.tally) {
        vote(person, name, said);
    } else if (root.dataset.phase === 'intro') {
        const animal = animals.get(said.slug);
        const line = document.createElement('li');
        line.innerHTML = `${thumb(animal, 36, 30)}<span><b>${esc(name)}</b> ${esc(animal.n)}</span>`;
        $('[data-heard]').prepend(line);
        while ($('[data-heard]').children.length > 6) $('[data-heard]').lastElementChild.remove();
    }
}

// An answer, typed in chat or sent from a phone.
function vote(person, name, said) {
    const slug = turn.tally.say(person, name, said);
    if (!turn.votes) return;
    // A line for whoever just answered. A fast chat gets a handful a second, and every vote still counts.
    if (slug && Date.now() - posted > 160) {
        posted = Date.now();
        const animal = animals.get(slug);
        show.post({ img: animal.i, name: guest(name), text: animal.n });
    }
    drawSoon();
}

// How many have answered, or why nobody can.
function peopleText({ people }) {
    if (!chatAnswers()) {
        if (auto) return note === 'spent' || note === 'none' ? say(NOTES[note]) : say('Lost the room. A new one opens after this match.');
        return say(`${twitchState === 'ended' ? 'Twitch signed you out' : note === 'spent' ? 'We’re out of rooms for now' : 'The room closed'}. Press “Type it in myself”.`);
    }
    if (room && twitchState !== 'on') return !room.on ? say(NOTES.away) : people ? say('{n} of {all} answered', { n: people, all: Math.max(people, room.people) }) : inside();
    if (twitchState !== 'on') return say(NOTES.lost);
    return people ? say('{n} viewers answered', { n: people }) : '';
}

let drawing = 0;
function drawSoon() {
    if (!drawing) drawing = setTimeout(() => { drawing = 0; if (turn?.votes) drawVotes(); }, 140);
}
const rows = new Map(); // slug -> its row in the live count
function drawVotes() {
    const { votes, round } = turn;
    const ranking = votes.ranking();
    const top = ranking.slice(0, 6);
    const box = $('[data-tally]');
    if (top.length) box.querySelector('.vc-none')?.remove();
    const before = new Map([...rows].map(([slug, row]) => [slug, row.getBoundingClientRect()]));
    for (const [slug, row] of rows) if (!top.some((animal) => animal.slug === slug)) { row.remove(); rows.delete(slug); }
    top.forEach((entry, index) => {
        let row = rows.get(entry.slug);
        if (!row) {
            const animal = animals.get(entry.slug);
            row = document.createElement('li');
            row.innerHTML = `${thumb(animal, 62, 54)}<span>${esc(animal.n)}</span><b></b><i></i>`;
            rows.set(entry.slug, row);
        }
        row.classList.toggle('first', index === 0);
        row.querySelector('b').textContent = entry.count;
        row.style.setProperty('--share', (entry.count / top[0].count).toFixed(3));
        if (box.children[index] !== row) box.insertBefore(row, box.children[index] || null);
    });
    if (!still) for (const [slug, row] of rows) {
        const [was, is] = [before.get(slug), row.getBoundingClientRect()];
        if (was && (was.left !== is.left || was.top !== is.top)) row.animate([{ transform: `translate(${was.left - is.left}px, ${was.top - is.top}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1)' });
        else if (!was) row.animate([{ transform: 'scale(.8)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180 });
    }
    $('[data-people]').textContent = peopleText(votes);
    const [away] = votes.turnedAway();
    $('[data-away]').textContent = away ? say('{n} said {animal}. {why}.', { n: away.count, animal: animals.get(away.slug).n, why: away.why }) : '';
    $('[data-lock]').disabled = !votes.people;
    // In a small room the last answer is in long before the clock is.
    if (turn.closing === undefined && turn.ends > Date.now()) $('[data-lock]').textContent = room?.on && twitchState !== 'on' && votes.people && votes.people >= room.people ? say('Everyone’s in') : say('Lock it in');
    const leader = top[0] ? animals.get(top[0].slug) : null;
    setFighter('you', leader, { maybe: Boolean(leader) });
    setSizes(leader, animals.get(round.slug));
}

/* ---------------------------------------------------------------- typing an answer here */

function askHere() {
    panel('pick');
    const chats = turn.side === 'you' ? animals.get(match.now.chat) : null;
    $('[data-locked]').hidden = !chats;
    $('[data-pick]').inert = byComputer(turn.side); // nobody types for it
    if (chats && solo) $('[data-locked]').innerHTML = `${thumb(chats, 58, 46)}<span>${rival()}: <b>${esc(chats.n)}</b></span>`;
    else if (chats) $('[data-locked]').innerHTML = `${thumb(chats, 58, 46)}<span>${say(`Chat is sending the <b>{animal}</b>${match.top ? ', {n} votes' : ''}`, { animal: esc(chats.n), n: match.top?.count })}</span>`;
    picker.open(say(byComputer(turn.side) ? 'The computer is looking' : turn.side === 'chat' ? 'What does chat say?' : 'Type any animal'));
}
const picker = makePicker(root, {
    blocked,
    look(animal) {
        setFighter('you', animal, { maybe: Boolean(animal) });
        setSizes(animal, animals.get(turn.round.slug));
    },
    pick: (slug) => turn.finish(slug),
    hint: () => (solo ? (turn.side === 'chat' ? '' : say('Win by less than the computer does.')) : say(turn.side === 'chat' ? 'Read your chat and send in the animal most people say.' : match.now.chat ? 'Win by less than chat does.' : 'Chat sent nobody. Any win takes the round.'))
});

/* ---------------------------------------------------------------- the fights */

function drawCard(side, slug, result = null) {
    const card = $(`[data-card="${side}"]`);
    const animal = slug ? animals.get(slug) : null;
    const how = !result ? (animal ? heavy(animal.w) : '') : result.end === 'win' ? say('{label}, {n} HP left', { label: LABELS[result.grade], n: result.hp }) : say(result.end === 'none' ? 'Nobody showed up' : result.end === 'draw' ? 'Double KO' : 'Cooked');
    card.className = `vc-card ${side}${result ? ` g-${result.grade}` : ''}`;
    card.innerHTML = `${animal ? thumb(animal, 112, 92) : '<i class="none">?</i>'}<div><em>${side === 'chat' ? rival() : esc(streamer())}</em><b>${animal ? esc(animal.n) : say('Nobody')}</b><small>${how}</small></div><strong>${result ? (result.points ? `+${result.points}` : 0) : ''}</strong>`;
}

// One side's animal against the round's opponent. The second fight shows the number it has to stay under.
async function bout(side, slug, round, toBeat = null) {
    const mine = slug ? animals.get(slug) : null;
    const result = resultFor(slug, round);
    arena.calm();
    root.dataset.turn = side;
    root.dataset.phase = 'fight';
    faceOff(mine, animals.get(round.slug));
    $('[data-who]').textContent = side === 'chat' ? say(solo ? 'Computer' : 'Chat') : streamer();
    const line = toBeat?.end === 'win' ? toBeat.hp : null;
    $('[data-goal]').style.width = line ? `${line}%` : '';
    $('[data-aim]').textContent = !line ? say('Any win takes it') : solo ? say('{label}, {n} HP left', { label: rival(), n: line }) : say('Chat: {n} HP', { n: line });
    root.classList.toggle('chasing', Boolean(toBeat));
    if (mine) await brawl(result, `${match.seed}:${match.played.length}:${side}:${slug}:${round.slug}`);
    else {
        crowd('none', 3);
        sfx.lose();
        show.finish('you', 'fall');
        show.emoji('them', '🥱', { rise: 46, duration: 1900, y: -16 });
        await wait(700);
    }
    arena.announce(result);
    drawCard(side, slug, result);
    arena.calm();
    await wait(1500);
    root.classList.remove('chasing');
    return result;
}

function verdict(round, picks, results) {
    const done = fought(round, picks, results.you, results.chat);
    const { winner } = done;
    const worth = new Map(); // a big chat says the same few animals thousands of times
    const pointsOf = (slug) => { if (!worth.has(slug)) worth.set(slug, resultFor(slug, round).points); return worth.get(slug); };
    const best = match.voters ? bestVoter(match.voters, pointsOf) : null;
    if (match.voters) match.board.add(match.voters, pointsOf);
    match.played.push(done);
    match.now = {};
    keepMatch();
    tellRoom('result', { picks, winner, best });
    root.dataset.phase = 'verdict';
    drawScore();
    for (const side of ['you', 'chat']) $(`[data-card="${side}"]`).classList.add(winner === side ? 'won' : winner === 'tie' ? 'even' : 'lost');
    show.stamp(winner === 'tie' ? say('Nobody takes it') : winner === 'chat' ? (solo ? say('{who} takes it', { who: rival() }) : say('Chat takes it')) : called() ? say('{who} takes it', { who: called() }) : say('You take it'), winner === 'tie' ? 'no' : 'extreme');
    if (solo && winner === 'chat') sfx.lose();
    else if (winner !== 'tie') {
        sfx.win();
        sfx.roar();
        show.confetti(70);
        show.cameras(22);
    }
    // The viewer who had the best answer, and whether anybody listened.
    const ignored = best && best.points > Math.max(results.chat.points, results.you.points);
    const kind = ignored ? 'ignored' : match.random ? 'random' : !picks.chat ? 'silent' : winner !== 'tie' ? (auto ? { you: 'computer', chat: 'people' }[winner] : solo ? { you: 'beaten', chat: 'beat' }[winner] : winner) : results.you.points ? 'tie' : 'cooked';
    const [nearest] = closest(engine, models[round.arena], round.slug, round.arena, match.before, 1);
    const closer = nearest && nearest.points > Math.max(results.you.points, results.chat.points, best?.points || 0)
        && !leftOut(engine, models[round.arena], round.slug, round.arena, nearest.hp);
    const theirs = best && { name: esc(guest(best.name)), animal: esc(animals.get(best.slug).n), n: resultFor(best.slug, round).hp };
    const small = [
        best && !ignored && say(best.slug === picks.chat ? '<b>{name}</b> said {animal} first' : 'Best in chat: <b>{name}</b> with {animal}, {n} HP left', theirs),
        closer && say('Closest possible: {animal}, {n} HP left', { animal: esc(animals.get(nearest.slug).n), n: nearest.hp })
    ].filter(Boolean).join('<br>');
    $('[data-best]').innerHTML = `${ignored ? `${say('<b>{name}</b> said <strong>{animal}</strong>, {n} HP left.', theirs)} ` : ''}${esc(lineFor(kind))}${small ? `<span>${small}</span>` : ''}`;
    const { over: finished } = score(match.played);
    const next = $('[data-next]');
    next.textContent = say(finished ? 'See who won' : 'Next round');
    $('[data-after]').hidden = false;
    next.focus({ preventScroll: true });
}

/* ---------------------------------------------------------------- the match */

const pressed = () => new Promise((resolve) => {
    $('[data-next]').addEventListener('click', () => { sfx.select(); resolve(); }, { once: true });
    if (auto) setTimeout(() => $('[data-next]').click(), PACE.next);
});

// Nobody touches the mouse for a long time here, when phones answer or the computer plays.
const stayAwake = keepAwake(() => auto || !['intro', 'over'].includes(root.dataset.phase));

// An animal goes in for one side, or nobody does.
function sent(side, slug) {
    match.now[side] = slug;
    if (slug) match.used.set(slug, side);
    keepMatch();
}

// `saved`: the match from before a reload. It goes on with the turn it was in, and with a full clock.
async function play(typed, saved = null) {
    unfinished = null;
    if (saved) match = { ...fromBefore(saved), typed };
    else {
        early = [];
        const seed = Math.floor(Math.random() * 1e6);
        const today = dayNumber(Date.now());
        const ordinary = dealForChat(seed, pools, today);
        const rounds = made ? dealSet(made, seed, { secret: secretOn(today, pools), ordinary, met }) : ordinary;
        match = { seed, typed, rounds, seconds: Number(root.querySelector('[name="seconds"]:checked').value), at: 0, used: new Map(), board: makeBoard(), played: [], voters: null, top: null, now: {}, before: [] };
    }
    const size = () => { const { size: people } = match.board; return people >= 200 ? '200+' : people >= 50 ? '50-199' : people >= 10 ? '10-49' : people ? '1-9' : '0'; };
    const from = solo ? 'solo' : auto ? (byChat() ? 'computer+twitch' : 'computer') : typed ? 'typed' : [twitchState === 'on' && 'twitch', room && 'room'].filter(Boolean).join('+');
    const about = { chat: from, ...(made && { set: made.theme }), ...(tongue() !== 'en' && { lang: tongue() }) };
    if (!saved && (!auto || room?.people)) measure('vs_chat_start', about); // a page playing to an empty room is nobody
    sfx.go();
    for (const { slug } of match.rounds) new Image().src = animals.get(slug).i;
    while (!score(match.played).over) {
        match.at = match.played.length;
        const round = match.rounds[match.at];
        met.add(round.slug);
        if (!('chat' in match.now)) {
            Object.assign(match, { voters: null, top: null, random: false, before: [...match.used.keys()] });
            keepMatch();
            sent('chat', await take('chat', round, solo ? COMPUTER_SECONDS : match.seconds, typed || (!auto && !chatAnswers())));
        }
        if (!('you' in match.now)) {
            tellRoom('turn', { picks: { chat: match.now.chat } });
            sent('you', await take('you', round, auto ? COMPUTER_SECONDS : YOUR_SECONDS, true));
        }
        const { chat, you } = match.now;
        tellRoom('fight', { picks: { chat, you } });
        screen('game', 'fight');
        stayAwake();
        root.dataset.arena = round.arena;
        drawScore();
        panel('duel');
        const them = animals.get(round.slug);
        $('[data-ask]').innerHTML = say(`Who <b>barely</b> beats {them}${round.arena === 'water' ? ' underwater' : ''}?`, { them: esc(round.say || one(them.n)) });
        $('[data-after]').hidden = true;
        drawCard('chat', chat);
        drawCard('you', you);
        picker.toTop();
        const chats = await bout('chat', chat, round);
        const yours = await bout('you', you, round, chats);
        verdict(round, { chat, you }, { chat: chats, you: yours });
        await pressed();
    }
    const end = score(match.played);
    if (!auto || match.board.size) measure('vs_chat_finish', { ...about, winner: end.winner, rounds: match.played.length, people: size() });
    over(end);
}

function over(end) {
    kept.set('sessionStorage', MATCH, null);
    screen('over');
    stayAwake();
    root.dataset.arena = 'land';
    picker.toTop();
    const name = streamer();
    $('[data-title]').textContent = end.winner === 'tie' ? say('Nobody wins') : end.winner === 'chat' ? say(solo ? 'The computer wins' : 'Chat wins') : called() ? say('{who} wins', { who: name }) : say('You win');
    $('[data-final]').innerHTML = `<small>${esc(name)}</small> <span class="you">${end.you}</span> : <span class="chat">${end.chat}</span> <small>${rival()}</small>`;
    const why = whyText(end, name, solo);
    $('[data-why]').hidden = !why;
    $('[data-why]').textContent = why;
    const top = match.board.top(5);
    const everybody = match.board.all();
    tellRoom('over', { winner: end.winner, top, people: everybody.length }, everybody.filter(({ person }) => person.startsWith(PHONE)).map(({ person, points, place }) => [person.slice(PHONE.length), points, place]));
    $('[data-top]').hidden = !top.length;
    $('[data-top]').dataset.caption = say('Best in chat');
    $('[data-top]').innerHTML = top.map((player, index) => `<li><i>${index + 1}</i><span>${esc(guest(player.name))}</span><b>${player.points}</b></li>`).join('');
    const cell = (side, { picks, winner, [side]: result }) => `<span${winner === side ? ' class="took"' : ''}>${side === 'chat' ? rival() : esc(name)}: ${picks[side] ? esc(animals.get(picks[side]).n) : say('nobody')}<small>${result.end === 'win' ? say('{n} HP left', { n: result.hp }) : say(LABELS[result.grade])}</small></span>`;
    $('[data-rows]').innerHTML = match.played.map((played) => `<li>${thumb(animals.get(played.round.slug), 46, 38)}${cell('you', played)}${cell('chat', played)}</li>`).join('');
    $('[data-status]').textContent = '';
    if (solo && end.winner === 'chat') sfx.lose();
    else { sfx.win(); sfx.roar(); }
    $('[data-title]').focus({ preventScroll: true });
}

async function share() {
    const [top] = match.board.top(1);
    const now = score(match.played);
    // Alone, a friend gets the same game in the same language.
    const words = solo ? `EXTREME DIFF: ${say('me')} ${now.you} - ${now.chat} ${say('Computer').toLocaleLowerCase(tongue())}\n${location.origin}${here('solo')}`
        : `${shareText(now, called() || 'me', top && { ...top, name: guest(top.name) })}\n${location.origin}/vs-chat`;
    try {
        await navigator.clipboard.writeText(words);
        $('[data-status]').textContent = say('Copied. Paste it anywhere.');
        measure('share', { method: 'copy', content_type: 'vs_chat' });
    } catch { $('[data-status]').textContent = words; }
}

/* ---------------------------------------------------------------- the room */

// Viewers who answer on their own phone (/join). It works on any site, next to Twitch or without it.
let room = null; // { code, people, on, since, link }. since: when its line last came up
const PHONE = 'room:'; // so a phone and a Twitch account are never taken for the same person
const chatAnswers = () => Boolean(room) || !['off', 'ended'].includes(twitchState);
let early = []; // answers from before a reload, which are here before the match goes on
function fromPhones(round, votes) {
    if (unfinished) early.push([round, votes]);
    if (!turn?.tally || round !== match.at) return;
    for (const [person, name, slug] of votes) vote(PHONE + person, name, { slug, sure: true });
}
const inside = () => (room.people ? say('{n} people are in', { n: room.people }) : say('Waiting for the first phone…'));

function hostIt({ code, key }) {
    const link = hostRoom({ code, key }, {
        onPeople(people) { room.people = people; if (people) company = Date.now(); drawRoom(); },
        onVotes: fromPhones,
        onLine(on) { Object.assign(room, { on, since: Date.now() }); drawRoom(); },
        onEnd(why) {
            room = null;
            note = why === 'moved' || why === 'spent' ? why : why === 'closed' || why === 'gone' ? 'shut' : 'down';
            drawIntro();
            drawRoom();
        }
    });
    room = { code, people: 0, on: false, since: 0, link };
    if (!unfinished) link.tell({ step: 'wait' }); // else the phones keep what they see until it goes on
    const address = `${location.origin}/join?c=${code}`;
    for (const node of all('[data-qr]')) node.innerHTML = qrSvg(address, say('QR code for {site}/join, room {code}', { site: location.host, code }));
    for (const node of all('[data-code]')) node.textContent = code;
    note = '';
    drawIntro();
    drawRoom();
}
function drawRoom() {
    for (const node of all('[data-room]')) node.hidden = !room;
    if (room) $('[data-inside]').textContent = room.on ? inside() : say('Connecting…');
    drawSoon();
}
// Where the match stands, for the phones (NOW in lib/room.mjs).
function tellRoom(step, more = {}, each = null) {
    if (!room) return;
    const { slug, arena: where } = match.rounds[match.at];
    const { you, chat } = score(match.played);
    const used = { chat: [], you: [] };
    for (const [animal, side] of match.used) used[side].push(animal);
    room.link.tell({ match: match.seed + 1, step, round: match.at, slug, arena: where, used, won: { you, chat }, count: match.top?.count || 0, people: match.voters?.length || 0, computer: auto, ...more }, each);
}

/* ---------------------------------------------------------------- Twitch */

let twitchState = 'off';
const clientId = root.dataset.twitch;
const twitch = clientId && !solo ? makeTwitch({
    clientId,
    page: `${location.origin}/vs-chat`,
    onMessage: heard,
    onState(state, now) {
        twitchState = state;
        channel = now;
        drawIntro();
        if (match && !match.typed) $('[data-name]').textContent = streamer();
        drawSoon();
    }
}) : null;

const NOTES = {
    connecting: 'Connecting to Twitch…', lost: 'Lost Twitch for a moment. Trying again…', ended: 'Twitch signed you out. Connect again.',
    no: 'You said no on Twitch, so nothing is connected.', failed: 'Twitch didn’t answer. Try again.',
    away: 'Lost the room for a moment. Trying again…', shut: 'The room closed. Open a new one.', moved: 'Your room is open in another tab.',
    down: 'Rooms can’t be reached right now. You can still type in what chat says.', none: 'Rooms aren’t open right now.',
    get spent() { return say('We’re out of rooms for now. They’re back {when}.', { when: whenBack() }) + (auto ? '' : ` ${say('Until then you can type in what chat says.')}`); },
    rested: 'Nobody joined for hours, so the computer closed its room. Press a button for a new one.'
};
let note = '';
function drawIntro() {
    const on = twitchState === 'on';
    const set = on || Boolean(room); // chat can answer by itself
    const ready = roster.length > 0;
    $('[data-ready]').hidden = !on;
    root.classList.toggle('connected', set);
    root.classList.toggle('roomy', Boolean(room));
    if (on) $('[data-linked]').innerHTML = say('<b>{name}</b>’s chat is connected. Ask them to type an animal.', { name: esc(channel.name) });
    $('[data-connect]').hidden = !twitch || on || twitchState === 'connecting' || twitchState === 'lost';
    $('[data-open]').hidden = Boolean(room);
    $('[data-open]').disabled = opening;
    $('[data-leave]').hidden = !twitch?.signedIn;
    $('[data-close]').hidden = !room;
    $('[data-auto]').hidden = Boolean(room);
    const button = $('[data-play]');
    button.className = set || stuck || solo || unfinished ? 'btn btn-gold btn-lg xd-play' : 'xd-link';
    button.disabled = opening || (!ready && !stuck);
    $('[data-fresh]').hidden = !unfinished || !ready;
    $('[data-play-text]').textContent = say(stuck ? 'Try again' : !ready ? 'Loading…' : unfinished ? (unfinished.won.over ? 'See who won' : 'Continue the match') : set || solo ? 'Start' : 'Or type in what chat says yourself');
    // Twitch's own page says a game may "appear in chat as your user". This one can't: it only asks to read (twitch-chat.js).
    $('[data-note]').textContent = say(auto ? NOTES[note] || note : NOTES[twitchState] || NOTES[note] || note || (unfinished && `${streamer()} ${unfinished.won.you} : ${unfinished.won.chat} ${rival()}`) || (!$('[data-connect]').hidden ? 'We only read your chat. We never post.' : set ? '' : 'Works on any site, or in a room full of people.'));
}

/* ---------------------------------------------------------------- nobody at the keyboard */

// /vs-chat?auto: the computer has the streamer's seat, and one match follows the other. For a stream that never stops,
// or for while a streamer is away. Whoever connected Twitch in this tab gets the answers from their chat. Without it
// a room opens by itself. How long things stay on the screen:
const PACE = { empty: 14000, alone: 7000, everyone: 4000, next: 8000, over: 15000, lobby: 15000, down: 20000 };
const FRESH = 6 * 3600000; // then the page loads again between two matches, for what changed on the site. The room stays
const ALONE = 5.75 * 3600000; // without a single phone for this long, the page gives its room back and waits for a button. An evening's stream is shorter
let company = Date.now(); // when a phone was last there
let noRoom = 'none'; // why there is no room (NOTES)
const byChat = () => Boolean(twitch?.signedIn); // Twitch's chat answers, so there is no room to pay for or to close
const night = new Map(); // everybody's points since the computer took over, for as long as this page is open
const rest = (ms) => new Promise((resolve) => setTimeout(resolve, ms)); // unlike the arena's wait, a click doesn't cut it short
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
const anyAnimal = () => pickOne([...models[turn.round.arena].keys()].filter((slug) => !blocked(slug) && !NEVER_OURS.includes(slug)));

// It types its answer like anybody else would.
async function computerPlays() {
    const mine = turn;
    const { slug, arena: where } = mine.round;
    const { you, chat } = score(match.played);
    const near = (count) => closest(engine, models[where], slug, where, [...match.used.keys()], count);
    const choice = (solo ? computerAlone(near(400), chat - you) : computerPicks(near(40), you - chat)) || anyAnimal();
    const pace = solo ? .4 : 1; // a stream wants to see it think. Somebody alone wants their turn
    await rest(2200 * pace);
    const { n: name } = animals.get(choice);
    const input = $('[data-input]');
    for (let letters = 1; letters <= name.length && turn === mine; letters += 1) {
        input.value = name.slice(0, letters);
        picker.suggest();
        await rest((70 + Math.random() * 110) * pace);
    }
    await rest(900 * pace);
    if (turn === mine) mine.finish(choice);
}

// Nobody here: a random animal goes in, so there is always a fight to watch. Everybody answered: no need to wait.
function hurryChat(left) {
    if (!turn.votes || turn.closing !== undefined || twitchState === 'on') return;
    const { people } = turn.votes;
    if (!people && !room?.people) {
        if (turn.seconds * 1000 - left >= (chatAnswers() ? PACE.empty : PACE.alone)) { turn.ends = Date.now(); turn.closing = 0; }
    } else if (room?.people && people >= room.people && left > PACE.everyone) {
        turn.ends = Date.now() + PACE.everyone;
        tellRoom('vote', { seconds: turn.seconds, left: PACE.everyone });
    }
}

async function playByItself() {
    root.classList.add('auto');
    document.body.classList.add('on-air');
    dispatchEvent(new Event('pointerdown')); // turns the sound on where a page may make some without a tap: in OBS
    $('.vc-title').textContent = say('Chat vs. the computer');
    const rule = $('.vc-rule').innerHTML = say(byChat() ? 'Type an animal in chat. The one most of you type fights first, then the computer’s.<br>The closer win takes the round.' : 'The animal most of you send fights first. Then the computer’s does.<br>The closer win takes the round.');
    for (;;) {
        if (!room && !byChat()) {
            const opened = await openRoom();
            if (!opened.error) hostIt(opened);
            else noRoom = opened.error === 'spent' ? 'spent' : 'none'; // the show goes on without one, and asks again before the next match
        }
        screen('intro');
        for (let left = unfinished ? 0 : PACE.lobby; left > 0; left -= 1000) {
            if (byChat() || !room || room.people) company = Date.now(); // without a room nobody could have come
            else if (Date.now() - company > ALONE) { room?.link.close(); location.replace(here('rested') + location.hash); return; }
            $('.vc-rule').innerHTML = byChat() || room ? rule : say(NOTES[noRoom]); // nobody can send anything then
            note = say(match ? 'Next match in {n}' : 'Starts in {n}', { n: left / 1000 });
            drawIntro();
            await rest(1000);
        }
        note = byChat() || room ? '' : noRoom;
        await play(false, unfinished);
        drawNight();
        await rest(PACE.over);
        if (performance.now() > FRESH) location.reload();
    }
}
// The best of everybody who played since the computer took over, for whoever is still there at the next match.
function drawNight() {
    for (const { person, name, points } of match.board.all()) night.set(person, { name, points: points + (night.get(person)?.points || 0) });
    const best = [...night.values()].filter(({ points }) => points > 0).sort((a, b) => b.points - a.points).slice(0, 5);
    $('[data-night]').hidden = !best.length;
    $('[data-night] ol').dataset.caption = say('Best so far');
    $('[data-night] ol').innerHTML = best.map(({ name, points }, index) => `<li><i>${index + 1}</i><span>${esc(guest(name))}</span><b>${points}</b></li>`).join('');
}
const startOver = (error) => { console.error('[vs-chat]', error); kept.set('sessionStorage', MATCH, null); setTimeout(() => location.reload(), PACE.down); };

/* ---------------------------------------------------------------- starting */

function drawMade() {
    if (!made) return;
    if (made.name && !auto && !solo) $('.vc-title').textContent = say('{who} vs. chat', { who: made.name });
    $('[data-set]').textContent = made.line;
    $('[data-set]').hidden = false;
}
drawMade();
// This page in another way of playing: the language comes along.
function here(way) {
    const query = [way, tongue() !== 'en' && `lang=${tongue()}`].filter(Boolean).join('&');
    return `/vs-chat${query && `?${query}`}`;
}
function drawSolo() {
    all('[data-friends]').forEach((link) => { link.href = here(''); });
    $('[data-alone]').href = here('solo');
    if (!solo) return;
    root.classList.add('solo');
    root.setAttribute('aria-label', say('You vs. the computer'));
    document.title = `${say('You vs. the computer')} | Extreme Diff`;
    $('.vc-title').textContent = say('You vs. the computer');
    $('.vc-rule').innerHTML = say('The computer names an animal, then you do.<br>The closer win takes the round. First to {n}.', { n: WINS });
    [say('The computer'), say('You')].forEach((name, index) => { all('.vc-how em')[index].textContent = name; });
    $('.vc-team.chat b').textContent = say('Computer');
    $('.vc-daily span').textContent = say('Today’s 7 fights, the same for everybody');
}
drawSolo();
let stuck = false; // the animals could not be loaded, or are taking too long
const retry = () => { stuck = true; drawIntro(); if (auto) setTimeout(() => { if (stuck) location.reload(); }, PACE.down); };
$('[data-play]').addEventListener('click', () => { if (stuck) location.reload(); else if (unfinished) play(!chatAnswers(), unfinished); else play(twitchState !== 'on' && !room); });
$('[data-fresh]').addEventListener('click', () => play(twitchState !== 'on' && !room));
$('[data-again]').addEventListener('click', () => play(twitchState !== 'on' && !room));
$('[data-share]').addEventListener('click', share);
$('[data-auto]').addEventListener('click', () => location.assign(here('auto') + location.hash)); // not a link: a search engine would open rooms
$('[data-connect]').addEventListener('click', () => twitch.signIn().catch(() => { note = 'failed'; drawIntro(); }));
$('[data-leave]').addEventListener('click', async () => { await twitch.leave(); twitchState = 'off'; channel = null; $('[data-heard]').replaceChildren(); drawIntro(); });
let opening = false;
$('[data-open]').addEventListener('click', async () => {
    opening = true;
    drawIntro();
    const opened = await openRoom();
    opening = false;
    if (opened.error) { note = opened.error; drawIntro(); }
    else { measure('vs_chat_room'); hostIt(opened); }
});
$('[data-close]').addEventListener('click', () => { room.link.close(); room = null; drawIntro(); drawRoom(); });
$('[data-lock]').addEventListener('click', lockEarly);
// Twitch is down, or the chat is on another site tonight: this turn is typed in by hand.
$('[data-typed]').addEventListener('click', () => {
    if (!turn?.votes) return;
    Object.assign(turn, { votes: null, seconds: YOUR_SECONDS, ends: Date.now() + YOUR_SECONDS * 1000 });
    askHere();
    tellRoom('vote', { seconds: YOUR_SECONDS, left: YOUR_SECONDS * 1000 });
});
// A stalled connection never fails, it just never answers.
const patience = setTimeout(retry, 15000);
// The streamer's own language. A theme is English unless its link says otherwise (?lang=).
const learned = made && !asked.has('lang') ? Promise.resolve(null) : learn();
learned.then((reader) => {
    if (!reader) return;
    if (made) made = setFrom(made.key, tongue());
    drawMade();
    translate(root);
    drawSolo();
    drawIntro();
    drawRoom();
});
chooser(root, learned);
Promise.all([loadAnimalIndex(), learned]).then(([loaded, reader]) => {
    clearTimeout(patience);
    if (!loaded.length) throw new Error('No animals');
    roster = named(loaded);
    animals = new Map(roster.map((animal) => [animal.s, animal]));
    for (const animal of roster) {
        for (const arena of ['land', 'water']) if (canFight(animal, arena)) models[arena].set(animal.s, toModel(animal));
    }
    const theirs = reader?.(roster);
    find = theirs?.find || makeFinder(roster);
    picker.load(roster, theirs?.lookUp);
    translate(root); // the animals of the example
    // An animal of that match is gone from the site, so it can't go on.
    if (unfinished && ![...unfinished.rounds, ...unfinished.used.map(([slug]) => ({ slug }))].every(({ slug }) => animals.has(slug))) {
        unfinished = null;
        room?.link.tell({ step: 'wait' });
    }
    stuck = false;
    drawIntro();
    if (solo && asked.has('go')) {
        asked.delete('go');
        history.replaceState(null, '', `${location.pathname}?${asked}${location.hash}`.replace('solo=', 'solo')); // a reload starts at the start
        play(true);
    }
}).catch(retry);
// The tab was reloaded: the room is still there, with everybody in it.
const before = solo ? null : roomFromBefore();
if (before) hostIt(before);
if (asked.has('rested')) {
    note = 'rested';
    asked.delete('rested');
    history.replaceState(null, '', location.pathname + (String(asked) && `?${asked}`) + location.hash);
    drawIntro();
}
if (auto) {
    const ready = setInterval(() => {
        if (!roster.length) return;
        clearInterval(ready);
        playByItself().catch(startOver);
    }, 200);
}
if (twitch) twitch.arrive(fromTwitch).then((answer) => {
    if (answer === 'no' || answer === 'failed') note = answer;
    if (twitch.signedIn) twitch.connect();
    drawIntro();
});
