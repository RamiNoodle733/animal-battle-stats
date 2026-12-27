// A viewer's phone in You vs. your chat (components/JoinRoom.astro): the code from the stream, an answer in every
// round, and then the viewer's own animal fights here too. The line to the room is scripts/room-link.js.
// The phone works out its own results, with the same battle model as the stream. They wait behind a button: a stream
// runs some seconds behind, and nobody wants to hear who won before they see it.
import engineModule from '../../../js/battle-engine.js';
import { canFight, fight } from '../lib/extreme-diff.mjs';
import { say, tongue, named, guest, one, whenBack } from '../lib/tongue.mjs';
import { lookUp } from '../lib/animal-names.mjs';
import { CODE } from '../lib/room.mjs';
import { isRare } from '../lib/rare-room.mjs';
import { isCommon } from '../lib/common-room.mjs';
import { joinRoom } from './room-link.js';
import { makeArena, drawClock } from './extreme-diff-arena.js';
import { makePicker } from './extreme-diff-picker.js';
import { keepAwake } from './awake.js';
import { learn, translate, chooser } from './tongue.js';
import { toModel } from './fighter.js';
import { loadAnimalIndex, searchAnimals, escapeHtml as esc } from './site.js';
import { measure } from './analytics.js';
import { sfx } from './sfx.js';

const engine = engineModule || globalThis.ABSBattleEngine;
const root = document.querySelector('[data-join]');
const $ = (selector) => root.querySelector(selector);
const arena = makeArena(root);
const { show } = arena;

let roster = [];
let animals = new Map();
const models = { land: new Map(), water: new Map() };

let code = '';
let link = null;
let me = null; // { name, animal }: what this phone is called in the room, always in English. guest() is how it reads here
let now = null; // where the match stands (NOW in lib/room.mjs)
let ends = 0; // when the round's clock runs out, by this phone's own clock
let mine = null; // at the end: [points, place]
let answers = new Map(); // round -> { foe, slug, points, sent, seen, first }. first: the one the room has, while another is on its way
let which = 0; // the match they are from (NOW.match in lib/room.mjs)
let shown = ''; // the step that is on the screen
let timeUp = false;
let told = -1; // the last round whose outcome has been on this screen
let ticking = 0;
let playing = null; // this phone's own fight, while it is on
const games = {}; // Load each word game only when its room opens.
let spawn = null;
let spawnAt = null;

const resultOf = (slug) => fight(engine, models[now.arena].get(slug), models[now.arena].get(now.slug), now.arena);
const bold = (slug) => one(esc(animals.get(slug).n), 'b');
const keyOf = (at) => `${at?.match || 0}:${at?.step || 'wait'}:${at?.round}:${at?.slug}`;
const thumb = ({ i }) => `<img src="${i}" width="56" height="48" alt="">`;
// Who the viewers play against: a streamer, or the computer in their seat.
const rival = () => (now?.computer ? 'computer' : 'streamer');
const Rival = () => say(now?.computer ? 'Computer' : 'Streamer');
const nth = (number) => (tongue() !== 'en' ? number : `${number}${{ 1: 'st', 2: 'nd', 3: 'rd' }[number % 100 > 10 && number % 100 < 14 ? 0 : number % 10] || 'th'}`);
const animalOf = (name) => { const word = name.replace(/ \d+$/, ''); return roster.find(({ n, en = n }) => en === word) || lookUp(roster.map((animal) => ({ ...animal, n: animal.en || animal.n })), word, searchAnimals).found[0] || null; };

function screen(name, phase = name) {
    for (const node of root.querySelectorAll('[data-screen]')) node.hidden = node.dataset.screen !== name;
    root.dataset.phase = phase;
    document.body.classList.toggle('in-room', name !== 'door');
}
// Either the box to type in, or a few words and at most one button.
function card(html) {
    if (html) picker.close();
    $('[data-pick]').hidden = Boolean(html);
    $('[data-card]').innerHTML = html;
}

/* ---------------------------------------------------------------- this phone's answers */

// Kept in this tab, so a reload in the middle of a match still knows them.
const KEPT = 'abs:room-answers';
function keep() {
    try { sessionStorage.setItem(KEPT, JSON.stringify({ code, which, answers: [...answers] })); } catch { /* storage is blocked, so a reload forgets them */ }
}
function remember() {
    try {
        const kept = JSON.parse(sessionStorage.getItem(KEPT));
        [answers, which] = kept?.code === code ? [new Map(kept.answers), kept.which || 0] : [new Map(), 0];
    } catch { [answers, which] = [new Map(), 0]; }
}
function newMatch(match = 0) {
    answers.clear();
    told = -1;
    which = match;
    keep();
}
// The points of every fight this phone has shown, and of the ones that are over anyway.
const pointsSoFar = () => [...answers].reduce((sum, [round, { points, sent, seen }]) => sum + (sent && (seen || round < (now?.round ?? 0)) ? points : 0), 0);
function drawTop() {
    $('[data-me]').textContent = guest(me.name);
    $('[data-me-pic]').hidden = !me.animal;
    if (me.animal) $('[data-me-pic]').src = me.animal.i;
    $('[data-round]').textContent = now && now.step !== 'wait' ? say('Round {n}', { n: now.round + 1 }) : '';
    const [points, number] = [String(pointsSoFar()), $('[data-points]')];
    if (number.textContent === points) return;
    number.classList.toggle('up', Number(points) > Number(number.textContent));
    number.textContent = points;
    $('[data-points-word]').textContent = points === '1' && tongue() === 'en' ? 'point' : say('points');
}
// This round's answer. One that the room never confirmed came in too late, and counts for nothing.
function given() {
    const answer = answers.get(now.round);
    if (!answer || answer.foe !== now.slug) return null;
    if (now.step === 'vote' || answer.sent) return answer;
    if (answer.first) answers.set(now.round, answer.first); else answers.delete(now.round);
    keep();
    return answer.first || null;
}

function answer(slug) {
    timeUp = false;
    const { points } = resultOf(slug);
    const had = given();
    answers.set(now.round, { foe: now.slug, slug, points, sent: false, seen: false, first: had?.sent ? had : had?.first });
    keep();
    link.vote(now.round, slug);
    said();
    show.enter('you');
    sfx.impact();
}

/* ---------------------------------------------------------------- a round, step by step */

const picker = makePicker(root, {
    blocked(slug) {
        if (slug === now.slug) return say('That’s who it has to beat');
        if (now.used.chat.includes(slug)) return say('Chat already used it');
        if (now.used.you.includes(slug)) return say(`The ${rival()} already used it`);
        if (!models[now.arena].has(slug)) return say(now.arena === 'water' ? 'Can’t fight underwater' : 'Can’t fight on land');
        return '';
    },
    look(animal) {
        arena.setFighter('you', animal, { maybe: Boolean(animal) });
        arena.setSizes(animal, animals.get(now.slug));
    },
    pick: answer,
    hint: () => say('It has to win, but only just.')
});

const STEPS = {
    // The match hasn't started. Whatever was answered here belongs to one that is gone.
    wait() {
        if (now) newMatch();
        screen('game', 'lobby');
        $('[data-ask]').hidden = true;
        show.reset();
        arena.setFighter('you', me.animal);
        show.sides.you.style.setProperty('--s', 1);
        card(`<p class="jr-big">${say('You’re <b>{name}</b>', { name: esc(guest(me.name)) })}</p><p>${say('Stay on this page and watch the stream. When the first fight comes up, you answer right here.')}</p><button class="xd-link" type="button" data-leave>${say('Wrong room? Leave')}</button>`);
    },

    // Everybody answers at the same time.
    vote() {
        // Answers to this round and later ones are from the match before, unless it's this very fight.
        for (const [round, { foe }] of answers) if (round >= now.round && !(round === now.round && foe === now.slug)) answers.delete(round);
        const them = animals.get(now.slug);
        const had = given();
        timeUp = false;
        screen('game', 'pick');
        root.dataset.arena = now.arena;
        arena.faceOff(had ? animals.get(had.slug) : null, them);
        $('[data-ask]').hidden = false;
        $('[data-ask]').innerHTML = say(`Who barely beats {them}${now.arena === 'water' ? ' underwater' : ''}?`, { them: bold(now.slug) });
        if (had) {
            link.vote(now.round, had.slug); // after a reload the room may not have it: the seat went with the old line
            said();
        } else {
            type();
            show.enter('them');
            sfx.go();
            navigator.vibrate?.(90); // they are looking at the stream, not at the phone
        }
        clearInterval(ticking);
        ticking = setInterval(tick, 200);
        tick();
    },

    // The answers are in, and it's the streamer's turn. Then both fight.
    turn: watch,
    fight: watch,

    result() {
        const had = given();
        const slug = had?.slug || now.picks.chat;
        watch();
        if (!slug || had?.seen) { outcome(); return; }
        const { n: name } = animals.get(slug);
        card(`<p class="jr-big">${had ? say('How did your <b>{animal}</b> do?', { animal: esc(name) }) : say('How did it go?')}</p><button class="btn btn-gold btn-lg" type="button" data-see>${say(had ? 'Watch my fight' : 'Show me')}</button><p class="jr-soft">${say('Let the stream show it first.')}</p>`);
    },

    over() {
        // Somebody who hasn't seen the last fight yet shouldn't read here who won.
        if (told !== now.round) {
            watch();
            card(`<p class="jr-big">${say('That was the last round')}</p><button class="btn btn-gold btn-lg" type="button" data-end>${say('See who won')}</button><p class="jr-soft">${say('Let the stream show it first.')}</p>`);
        } else theEnd();
    }
};

function theEnd() {
    screen('over');
    const { you, chat } = now.won;
    $('[data-title]').textContent = say(now.winner === 'chat' ? 'Chat wins' : now.winner === 'you' ? `The ${rival()} wins` : 'Nobody wins');
    $('[data-final]').innerHTML = `${say('Chat')} <b>${chat}</b> : <b>${you}</b> ${Rival()}${you === chat && now.winner !== 'tie' ? `<small>${say('Tied on rounds, so points decided it')}</small>` : ''}`;
    const [points, place] = mine || [];
    $('[data-place]').innerHTML = place
        ? say(`<span>You finished</span><b>{place}</b><span>${now.people > 1 ? 'of {all}, with' : 'with'} {points} points</span>`, { place: nth(place), all: now.people, points })
        : say('<span>You didn’t answer this time. Next match is yours.</span>');
    $('[data-stay]').textContent = say('Stay here for the next match.');
    if (place) {
        sfx.win();
        measure('room_finish', { rounds: answers.size });
    }
    $('[data-title]').focus({ preventScroll: true });
}

function type(byTap = false) {
    card('');
    // Without a tap, a phone keeps its keyboard closed anyway.
    picker.open(say('Type any animal'), { focus: byTap || !picker.touch() });
}
// The answer is in, and can still change. Until another one is sent, this one stands.
function said() {
    const had = answers.get(now.round);
    const animal = had ? animals.get(had.slug) : null;
    arena.setFighter('you', animal);
    arena.setSizes(animal, animals.get(now.slug));
    if (!had) { card(`<p class="jr-big">${say('Time’s up')}</p><p>${say('You get the next one.')}</p>`); return; }
    card(`<p class="jr-big">${say('You said <b>{animal}</b>', { animal: esc(animal.n) })}</p><p>${say(!had.sent ? 'Sending…' : timeUp ? 'Time’s up. Watch the stream.' : 'It’s in. Watch the stream.')}</p>${timeUp ? '' : `<button class="btn" type="button" data-change>${say('Change it')}</button>`}`);
}
function tick() {
    if (now?.step !== 'vote') { clearInterval(ticking); return; }
    const left = Math.max(0, ends - Date.now());
    drawClock($('[data-clock]'), left, now.seconds || 45, { quiet: answers.has(now.round) });
    if (left > 0 || timeUp) return;
    // What was typed and not sent yet goes in by itself, as in the daily game.
    if (picker.typed) answer(picker.typed);
    timeUp = true;
    said();
}

function watch() {
    clearInterval(ticking);
    const late = answers.has(now.round) && !answers.get(now.round).sent;
    const had = given();
    const chats = animals.get(now.picks.chat);
    screen('game', 'watch');
    root.dataset.arena = now.arena;
    $('[data-ask]').hidden = true;
    arena.faceOff(animals.get(had?.slug) || chats || null, animals.get(now.slug));
    const about = had ? (had.slug === now.picks.chat ? say('That’s yours.') : say('You said {animal}.', { animal: bold(had.slug) })) : late ? say('Yours came in too late.') : '';
    card(`<p class="jr-big">${chats ? say('Chat sends in {animal}', { animal: bold(chats.s) }) : say('Chat sent nobody')}</p><p>${chats && now.people ? `${say('{n} of {all} said it.', { n: now.count, all: now.people })} ` : ''}${about}</p><p class="jr-soft">${say(now.step === 'turn' ? `Now the ${rival()} has to win by less.` : 'They’re fighting. Watch the stream.')}</p>`);
}

// This phone's own fight, with everything the stream's fights have.
async function see() {
    const key = keyOf(now);
    const had = given();
    const slug = had?.slug || now.picks.chat;
    const how = resultOf(slug);
    root.dataset.phase = 'fight';
    card(`<p class="jr-soft">${say('Tap the fight to skip it.')}</p>`);
    arena.calm();
    arena.faceOff(animals.get(slug), animals.get(now.slug));
    playing = arena.brawl(how, `${code}:${now.round}:${slug}:${now.slug}`);
    await playing;
    playing = null;
    if (had) { had.seen = true; keep(); }
    if (keyOf(now) !== key) return; // the next round didn't wait
    arena.announce(how);
    outcome();
}

// How it went: this phone's animal, the best one in the room, and who took the round.
function outcome() {
    told = now.round;
    root.dataset.phase = 'verdict';
    const had = given();
    const how = had && resultOf(had.slug);
    const { best, winner, picks, won } = now;
    const first = Boolean(had && best && best.name === me.name);
    const left = (slug) => { const { end, hp } = resultOf(slug); return end === 'win' ? say('{n} HP left', { n: hp }) : say(end === 'draw' ? 'Double KO' : 'Lost'); };
    const side = (who, slug, took) => `<li class="${took ? 'won' : ''}">${slug ? thumb(animals.get(slug)) : '<i></i>'}<span><em>${who}</em><b>${slug ? esc(animals.get(slug).n) : say('Nobody')}</b><small>${slug ? left(slug) : say('Sent no animal')}</small></span></li>`;
    card([
        how && `<p class="jr-won g-${how.grade}"><b>+${how.points}</b><span>${say(how.end === 'win' ? 'Your {animal} won with {n} HP left' : how.end === 'draw' ? 'Your {animal} took them both out' : 'Your {animal} got cooked', { animal: esc(animals.get(had.slug).n), n: how.hp })}</span></p>`,
        first ? `<p class="jr-star"><b>${say('The closest answer in the whole room.')}</b></p>`
            : had && had.slug === best?.slug ? `<p class="jr-star"><b>${say('Nobody in the room got closer.')}</b></p>`
            : best && animals.has(best.slug) ? `<p class="jr-star">${say('Closest in the room: <b>{name}</b> with {animal}, {left}', { name: esc(guest(best.name)), animal: bold(best.slug), left: left(best.slug) })}</p>` : '',
        `<ul class="jr-both">${side(say('Chat'), picks.chat, winner === 'chat')}${side(Rival(), picks.you, winner === 'you')}</ul>`,
        `<p class="jr-soft">${say(winner === 'chat' ? 'Chat takes the round.' : winner === 'you' ? `The ${rival()} takes the round.` : 'Nobody takes the round.')} ${say(`Chat {chat}, ${rival()} {you}.`, won)}</p>`
    ].filter(Boolean).join(''));
    drawTop();
    if (first) { show.confetti(60); sfx.win(); }
}

/* ---------------------------------------------------------------- the line to the room */

async function drawSpawn(at) {
    const { game } = at;
    const make = game === 'common' ? (await import('./join-common.js')).makeCommon : (await import('./join-rare.js')).makeRare;
    if (at !== spawnAt || !me) return;
    games[game] ||= make({ box: $(`[data-screen="${game}"]`), send: (round, slug) => link?.vote(round, slug), leave });
    spawn = games[game];
    if (root.dataset.phase !== game) screen(game);
    spawn.draw({ ...at, me });
}
function draw() {
    if (spawnAt) { drawSpawn(spawnAt); return; }
    if (!roster.length || !me) return;
    const key = keyOf(now);
    if (key === shown) return;
    shown = key;
    STEPS[now?.step || 'wait']();
    drawTop();
}

function enter(typed) {
    code = typed.trim();
    if (!CODE.test(code)) { out(code.length < 5 ? 'The code has five numbers.' : WHY.gone); return; }
    link?.leave();
    [me, now, mine, shown, timeUp, told, hosted, online, spawnAt] = [null, null, null, '', false, -1, true, true, null];
    spawn?.stop();
    remember();
    history.replaceState(null, '', `/join?c=${code}`);
    screen('game', 'watch');
    $('[data-ask]').hidden = true;
    drawLine();
    card(`<p class="jr-big">${say('Joining <b>{code}</b>', { code })}</p>`);
    let counted = false;
    link = joinRoom(code, {
        onYou(name) {
            me = { name, animal: animalOf(name) };
            if (!counted) measure('room_join');
            counted = true;
            draw();
        },
        async onNow(next, people, result) {
            if (isRare(next.slug) || isCommon(next.slug)) {
                const game = isCommon(next.slug) ? 'common' : 'rare';
                if (spawnAt?.game !== game) { spawn?.stop(); spawn = null; }
                spawnAt = { game, now: next, ends: Date.now() + next.left, mine: result };
                clearInterval(ticking);
                [now, shown] = [null, ''];
                if (playing) { arena.hurryUp(); await playing; }
                draw();
                return;
            }
            if (spawnAt) { spawnAt = null; spawn?.stop(); }
            const before = now;
            [now, mine, ends] = [next, result, Date.now() + next.left];
            // Another match, also for a phone that was away when the last one ended.
            if (next.match ? next.match !== which : before?.step === 'over' && next.step !== 'over') newMatch(next.match);
            // The clock was started again, because the streamer types it in this time.
            if (timeUp && next.step === 'vote' && next.left > 0) shown = '';
            if (playing && keyOf(before) !== keyOf(next)) { arena.hurryUp(); await playing; }
            draw();
        },
        onTook(round, slug) {
            if (spawnAt) { spawn?.took(round, slug); return; }
            // After a reload the room still knows the answer, even if this phone doesn't.
            if (now?.round !== round || !animals.has(slug)) return;
            const had = answers.get(round);
            answers.set(round, { foe: now.slug, slug, points: resultOf(slug).points, seen: false, ...(had?.slug === slug && had), sent: true, first: undefined });
            keep();
            const changing = had?.slug === slug && !$('[data-pick]').hidden;
            if (now.step === 'vote' && shown === keyOf(now) && !changing) said();
        },
        onHost(on) { hosted = on; drawLine(); },
        onLine(on) { online = on; drawLine(); },
        onEnd(why) {
            link = null;
            stayAwake();
            if (spawnAt && spawn?.stays(why === 'closed' ? 'The streamer closed the room.' : '')) return;
            // The match is over and they are reading how they did.
            if (now?.step === 'over' && (why === 'closed' || why === 'spent')) { $('[data-stay]').textContent = why === 'closed' ? say('The streamer closed the room.') : WHY.spent; return; }
            out(WHY[why] || WHY.odd, why === 'moved');
        }
    });
    stayAwake();
}

let [hosted, online] = [true, true];
function drawLine() {
    const words = !online ? 'Reconnecting…' : !hosted ? 'The streamer’s page dropped out. Stay here.' : '';
    for (const line of root.querySelectorAll('[data-line]')) [line.hidden, line.textContent] = [!words, say(words)];
}

// Back to the code, with a line that says why.
const WHY = {
    gone: 'There’s no room with that code. Look at the stream and try again.', closed: 'That room is closed now. If the stream goes on, type its new code.',
    full: 'That room is full. Try again in a minute.', get spent() { return say('We’re out of rooms for now. They’re back {when}.', { when: whenBack() }); },
    moved: 'You opened this room in another tab.', odd: 'That didn’t work. Try the code again.', down: 'Can’t reach the room. Check your connection and try again.'
};
function out(why, same = false) {
    clearInterval(ticking);
    spawnAt = null;
    spawn?.stop();
    screen('door', 'intro');
    history.replaceState(null, '', '/join');
    $('[data-note]').textContent = say(why);
    $('[data-code]').value = same ? code : '';
    if (!picker.touch()) $('[data-code]').focus();
}

function leave() { link?.leave(); link = null; stayAwake(); out(''); }

const stayAwake = keepAwake(() => Boolean(link));

/* ---------------------------------------------------------------- starting */

$('[data-door]').addEventListener('submit', (event) => { event.preventDefault(); enter($('[data-code]').value); });
$('[data-code]').addEventListener('input', ({ target }) => {
    const digits = target.value.replace(/\D/g, '').slice(0, 5);
    if (target.value !== digits) target.value = digits;
    $('[data-note]').textContent = '';
    if (CODE.test(digits)) enter(digits); // nothing left to press
});
$('[data-card]').addEventListener('click', ({ target }) => {
    if (target.closest('[data-see]')) see();
    else if (target.closest('[data-end]')) theEnd();
    else if (target.closest('[data-leave]')) leave();
    else if (target.closest('[data-change]')) type(true);
});

const learned = learn();
Promise.all([loadAnimalIndex(), learned]).then(([loaded, reader]) => {
    if (!loaded.length) { out('The animals didn’t load. Check your connection and open the page again.'); return; }
    roster = named(loaded);
    animals = new Map(roster.map((animal) => [animal.s, animal]));
    for (const animal of roster) for (const where of ['land', 'water']) if (canFight(animal, where)) models[where].set(animal.s, toModel(animal));
    picker.load(roster, reader?.(roster).lookUp);
    if (me) me.animal ||= animalOf(me.name);
    draw();
});
const asked = new URLSearchParams(location.search).get('c');
chooser(root, learned);
learned.then((reader) => {
    if (reader) translate(root);
    if (asked) enter(asked);
    else if (!picker.touch()) $('[data-code]').focus({ preventScroll: true });
});
