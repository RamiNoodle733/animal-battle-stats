// Runs You vs. your chat (components/ExtremeChat.astro). Each round the chat has its turn, then the streamer,
// then both animals fight the same opponent and the closer win takes the round. The rules are in
// lib/extreme-chat.mjs, Twitch in scripts/twitch-chat.js, and the arena moves through extreme-diff-show.js.
// setFighter, setSizes, wait and brawl follow scripts/extreme-diff.js, which also carries days, saves and rivals.
import engineModule from '../../../js/battle-engine.js';
import pools from '../../../data/extreme-diff-fighters.json';
import facing from '../../../data/art-facing.json';
import { LABELS, NOBODY, dayNumber, canFight, fight, blows, closest, weight } from '../lib/extreme-diff.mjs';
import { YOUR_SECONDS, dealForChat, makeFinder, makeTally, makeBoard, bestVoter, roundWinner, score, lineFor, whyText, shareText } from '../lib/extreme-chat.mjs';
import { lookUp, spelledLike } from '../lib/animal-names.mjs';
import { notAnAnimal } from '../lib/extreme-diff-comments.mjs';
import { makeShow, still } from './extreme-diff-show.js';
import { makeTwitch } from './twitch-chat.js';
import { toModel } from './fighter.js';
import { loadAnimalIndex, searchAnimals, artVars, escapeHtml as esc } from './site.js';
import { measure } from './analytics.js';
import { sfx } from './sfx.js';

const engine = engineModule || globalThis.ABSBattleEngine;
const root = document.querySelector('[data-extreme-chat]');
const $ = (selector) => root.querySelector(selector);
const show = makeShow(root);
const touch = matchMedia('(pointer: coarse)');
const facesLeft = new Set(facing.left);
const input = $('[data-input]');
const list = $('[data-list]');

// A stream runs a few seconds behind, so the last answers are still on their way when the clock says 0.
const LATE = 4000;
// Programs that answer in chat. They have no opinion about animals.
const BOTS = new Set(['nightbot', 'streamelements', 'streamlabs', 'moobot', 'fossabot', 'wizebot', 'sery_bot', 'soundalerts', 'botrixoficial', 'pokemoncommunitygame', 'own3d', 'tangiabot', 'kofistreambot', 'blerp']);

let roster = [];
let animals = new Map();
const models = { land: new Map(), water: new Map() };
let find = () => null;
let match = null; // { typed, rounds, used: slug -> side, board, played: [{ round, picks, you, chat, winner }] }
let turn = null; // whose turn it is: { side, round, votes, ends, seconds, finish(slug) }
let matches = [];
let active = 0;
let ticking = 0;

/* ---------------------------------------------------------------- small helpers */

const thumb = (animal, width, height) => `<img src="${animal.i}" width="${width}" height="${height}" alt="">`;
const count = (number, one, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;
const resultFor = (slug, { slug: opponent, arena }) => (slug ? fight(engine, models[arena].get(slug), models[arena].get(opponent), arena) : NOBODY);

// A pause the streamer can cut short by tapping the arena.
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
    const tag = $(`[data-tag="${side}"]`);
    tag.querySelector('b').textContent = animal ? animal.n : '';
    tag.querySelector('small').textContent = animal ? weight(animal.w) : '';
    tag.classList.toggle('long', animal?.n.length > 15);
}
// The heavier animal stands taller, softened so a meerkat facing an elephant can still be seen.
function setSizes(mine, theirs) {
    const top = Math.max(mine?.w || 0, theirs.w);
    const size = (animal) => Math.max(0.46, Math.min(1, (animal.w / top) ** 0.14));
    show.sides.you.style.setProperty('--s', mine ? size(mine).toFixed(3) : 1);
    show.sides.them.style.setProperty('--s', size(theirs).toFixed(3));
}

function screen(name, phase = name) {
    for (const node of root.querySelectorAll('[data-screen]')) node.hidden = node.dataset.screen !== name;
    root.dataset.phase = phase;
}
const panel = (name) => { for (const part of ['votes', 'pick', 'duel']) $(`[data-${part}]`).hidden = part !== name; };
const toTop = () => {
    window.scrollTo({ top: 0 });
    document.querySelector('.screen')?.scrollTo({ top: 0 });
};
// Who is playing against the chat, as the screen says it.
let channel = null;
const streamer = () => (match?.typed === false && channel ? channel.name : 'You');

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
    if (slug === round.slug) return 'That’s who it has to beat';
    if (match.used.has(slug)) return match.used.get(slug) === 'chat' ? 'Chat already used it' : `${streamer()} already used it`;
    if (!models[round.arena].has(slug)) return round.arena === 'water' ? 'Can’t fight underwater' : 'Can’t fight on land';
    return '';
}

// One side's turn. Resolves with the animal it sends in, or null when nobody was named.
function take(side, round, seconds, typed) {
    const them = animals.get(round.slug);
    skip = false;
    root.dataset.turn = side;
    root.dataset.arena = round.arena;
    screen('game', 'pick');
    show.reset();
    setFighter('them', them);
    setFighter('you', null);
    setSizes(null, them);
    show.health('you', 100);
    show.health('them', 100);
    $('[data-who]').textContent = side === 'chat' ? 'Chat' : streamer();
    $('[data-aim]').textContent = 'Finish here';
    $('[data-goal]').style.width = '';
    $('[data-react]').replaceChildren();
    const beats = `barely beats a${/^[aeiou]/i.test(them.n) ? 'n' : ''} <b>${esc(them.n)}</b>${round.arena === 'water' ? ' underwater' : ''}?`;
    $('[data-ask]').innerHTML = side === 'you' ? `<em>${esc(streamer() === 'You' ? 'Your turn' : streamer())}</em>: who ${beats}` : `<em>Chat</em>: who ${beats}`;
    drawScore();
    toTop();
    return new Promise((resolve) => {
        turn = {
            side, round, seconds,
            began: Date.now(),
            ends: Date.now() + seconds * 1000,
            votes: side === 'chat' && !typed ? makeTally(blocked, round.slug) : null,
            finish(slug) {
                clearInterval(ticking);
                clearTimeout(drawing);
                drawing = 0;
                input.blur();
                turn = null;
                resolve(slug);
            }
        };
        if (turn.votes) askChat(); else askHere();
        clearInterval(ticking);
        lastSecond = null;
        ticking = setInterval(tick, 200);
        tick();
        if (side === 'chat') show.enter('them');
    });
}

let lastSecond = null;
function tick() {
    const left = Math.max(0, (turn.ends - Date.now()) / 1000);
    const seconds = Math.ceil(left);
    const clock = $('[data-clock]');
    clock.style.setProperty('--left', (left / turn.seconds).toFixed(3));
    clock.classList.toggle('low', seconds <= 5);
    if (seconds !== lastSecond) {
        clock.querySelector('b').textContent = seconds;
        if (lastSecond !== null && seconds <= 5 && seconds > 0) sfx.countdown();
        lastSecond = seconds;
    }
    if (left > 0) return;
    if (turn.votes) {
        if (Date.now() - turn.ends < LATE && twitchState === 'on') $('[data-lock]').textContent = 'Last ones in…';
        else lockIn();
    } else send(input.value.trim().length > 1 && matches[active] && !blocked(matches[active].s) ? matches[active].s : null);
}

/* ---------------------------------------------------------------- the chat answers */

function askChat() {
    panel('votes');
    rows.clear();
    $('[data-tally]').innerHTML = '<li class="vc-none">Type an animal in chat</li>';
    $('[data-people]').textContent = '';
    $('[data-away]').textContent = '';
    $('[data-lock]').textContent = 'Lock it in';
    $('[data-lock]').disabled = true;
    drawVotes();
}
function lockIn() {
    const { votes, finish } = turn;
    match.voters = votes.voters();
    match.top = votes.ranking()[0] || null;
    finish(match.top?.slug || null);
}

// Every chat message comes through here, whatever is on screen.
let posted = 0;
function heard({ person, login, name, text, streamer: own }) {
    // The streamer has their own turn. On the start screen their words count too: that's how they try it out.
    if ((own && root.dataset.phase !== 'intro') || BOTS.has(login)) return;
    const said = find(text);
    if (!said) return;
    if (turn?.votes) {
        const slug = turn.votes.say(person, name, said);
        if (!slug) { drawSoon(); return; }
        // A line for whoever just voted. A fast chat gets a handful a second, and every vote still counts.
        if (Date.now() - posted > 160) {
            posted = Date.now();
            const animal = animals.get(slug);
            show.post({ img: animal.i, name, text: animal.n });
        }
        drawSoon();
    } else if (root.dataset.phase === 'intro') {
        const animal = animals.get(said.slug);
        const line = document.createElement('li');
        line.innerHTML = `${thumb(animal, 36, 30)}<span><b>${esc(name)}</b> ${esc(animal.n)}</span>`;
        $('[data-heard]').prepend(line);
        while ($('[data-heard]').children.length > 6) $('[data-heard]').lastElementChild.remove();
    }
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
    $('[data-people]').textContent = twitchState === 'ended' ? 'Twitch signed you out. Press “Type it in myself”.' : twitchState !== 'on' ? NOTES.lost : votes.people ? `${count(votes.people, 'viewer')} answered` : '';
    const [away] = votes.turnedAway();
    $('[data-away]').textContent = away ? `${away.count} said ${animals.get(away.slug).n}. ${away.why}.` : '';
    $('[data-lock]').disabled = !votes.people;
    const leader = top[0] ? animals.get(top[0].slug) : null;
    setFighter('you', leader, { maybe: Boolean(leader) });
    setSizes(leader, animals.get(round.slug));
}

/* ---------------------------------------------------------------- typing an answer here */

function askHere() {
    panel('pick');
    input.value = '';
    input.placeholder = turn.side === 'chat' ? 'What does chat say?' : 'Type any animal';
    const chats = turn.side === 'you' ? animals.get(match.now.chat) : null;
    $('[data-locked]').hidden = !chats;
    if (chats) $('[data-locked]').innerHTML = `${thumb(chats, 58, 46)}<span>Chat is sending the <b>${esc(chats.n)}</b>${match.top ? `, ${count(match.top.count, 'vote')}` : ''}</span>`;
    suggest();
    input.focus({ preventScroll: true });
}
function suggest() {
    if (!turn) return;
    const query = input.value.trim();
    let { found, word, sure } = query ? lookUp(roster, query, searchAnimals) : { found: [], word: '', sure: null };
    const joke = query && !found.length ? notAnAnimal(query) : null;
    if (query && !found.length && !joke) found = spelledLike(roster, query);
    // Animals that can enter come first, then the one with that name, then whole words: "bear" means a Polar Bear before a Bearded Vulture.
    const rank = (animal) => (blocked(animal.s) ? 4 : 0) + (animal === sure ? 0 : animal.n.toLowerCase().split(/[\s-]+/).includes(word) ? 1 : 2);
    matches = found.sort((a, b) => rank(a) - rank(b)).slice(0, 6);
    active = 0;
    list.innerHTML = matches.map((animal, index) => {
        const why = blocked(animal.s);
        return `<li role="option" id="vc-option-${index}" data-slug="${animal.s}" aria-selected="false"${why ? ' aria-disabled="true"' : ''}>${thumb(animal, 46, 40)}<span>${esc(animal.n)}<small>${esc(why || weight(animal.w))}</small></span></li>`;
    }).join('');
    input.setAttribute('aria-expanded', String(matches.length > 0));
    $('[data-hint]').textContent = matches.length ? '' : query ? joke || 'No animal by that name. Try another.'
        : turn.side === 'chat' ? 'Read your chat and send in the animal most people say.' : match.now.chat ? 'Win by less than chat does.' : 'Chat sent nobody. Any win takes the round.';
    highlight();
}
function highlight() {
    [...list.children].forEach((item, index) => item.setAttribute('aria-selected', String(index === active)));
    const animal = matches[active];
    if (animal) input.setAttribute('aria-activedescendant', `vc-option-${active}`);
    else input.removeAttribute('aria-activedescendant');
    const ready = animal && !blocked(animal.s) ? animal : null;
    setFighter('you', ready, { maybe: Boolean(ready) });
    setSizes(ready, animals.get(turn.round.slug));
}
function refuse(item) {
    sfx.error();
    item?.animate?.([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 200 });
}
function choose(slug, item) {
    if (!turn || turn.votes || !animals.has(slug)) return;
    if (blocked(slug)) refuse(item);
    else send(slug);
}
function send(slug) {
    root.classList.remove('typing');
    turn.finish(slug);
}

/* ---------------------------------------------------------------- the fights */

const FACES = { hit: ['😱', '😬', '👀', '🔥'], hush: ['😨', '👀'], end: ['🔥', '🔥', '😱', '👏'], stomp: ['💀', '😭', '🥱'], none: ['🦗', '👀'] };
const crowd = (beat, faces) => show.react(FACES[beat], faces);

async function brawl(result, words) {
    const steps = blows(result, words);
    const tight = result.hp <= 15;
    const rout = result.hp > 70;
    const winner = result.end === 'loss' ? 'them' : 'you';
    const loser = show.other(winner);
    let now = { you: 100, them: 100 };
    sfx.whoosh();
    show.enter('you');
    await wait(rout ? 520 : 460);
    for (const [index, after] of steps.entries()) {
        const last = index === steps.length - 1;
        if (last && tight) {
            // Everything goes quiet before the hit that settles it.
            show.hush(true);
            crowd('hush', 3);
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
            for (const side of ['you', 'them']) if (now[side] > after[side]) show.damage(side, now[side] - after[side]);
        }
        show.health('you', after.you);
        show.health('them', after.them);
        now = after;
        if (last) break;
        crowd('hit', 3);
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
        if (winner === 'them') setTimeout(() => show.emoji('you', '👻', { rise: 130, sway: 14, duration: 2200, size: 2.8 }), 420);
    }
    sfx.ko();
    crowd(rout ? 'stomp' : 'end', rout ? 6 : 9);
    await wait(rout ? 620 : 380);
}

function drawCard(side, slug, result = null) {
    const card = $(`[data-card="${side}"]`);
    const animal = slug ? animals.get(slug) : null;
    const how = !result ? (animal ? weight(animal.w) : '') : result.end === 'win' ? `${LABELS[result.grade]}, ${result.hp} HP left` : result.end === 'none' ? 'Nobody showed up' : result.end === 'draw' ? 'Double KO' : 'Cooked';
    card.className = `vc-card ${side}${result ? ` g-${result.grade}` : ''}`;
    card.innerHTML = `${animal ? thumb(animal, 112, 92) : '<i class="none">?</i>'}<div><em>${side === 'chat' ? 'Chat' : esc(streamer())}</em><b>${animal ? esc(animal.n) : 'Nobody'}</b><small>${how}</small></div><strong>${result ? (result.points ? `+${result.points}` : 0) : ''}</strong>`;
}

// One side's animal against the round's opponent. The second fight shows the number it has to stay under.
async function bout(side, slug, round, toBeat = null) {
    const [mine, them] = [slug ? animals.get(slug) : null, animals.get(round.slug)];
    const result = resultFor(slug, round);
    skip = false;
    root.dataset.turn = side;
    root.dataset.phase = 'fight';
    show.reset();
    setFighter('them', them);
    setFighter('you', mine);
    setSizes(mine, them);
    show.health('you', 100);
    show.health('them', 100);
    $('[data-who]').textContent = side === 'chat' ? 'Chat' : streamer();
    const line = toBeat?.end === 'win' ? toBeat.hp : null;
    $('[data-goal]').style.width = line ? `${line}%` : '';
    $('[data-aim]').textContent = line ? `Chat: ${line} HP` : 'Any win takes it';
    root.classList.toggle('chasing', Boolean(toBeat));
    if (mine) await brawl(result, `${match.seed}:${match.played.length}:${side}:${slug}:${round.slug}`);
    else {
        crowd('none', 3);
        sfx.lose();
        show.finish('you', 'fall');
        show.emoji('them', '🥱', { rise: 46, duration: 1900, y: -16 });
        await wait(700);
    }
    show.stamp(LABELS[result.grade], result.grade);
    if (result.grade === 'extreme') {
        show.goal(true);
        sfx.win();
        show.cameras(18);
    } else if (result.end === 'win') sfx.impact();
    else sfx.lose();
    drawCard(side, slug, result);
    skip = false;
    await wait(1500);
    root.classList.remove('chasing');
    return result;
}

function verdict(round, picks, results) {
    const winner = roundWinner(results.you, results.chat);
    const pointsOf = (slug) => resultFor(slug, round).points;
    const best = match.voters ? bestVoter(match.voters, pointsOf) : null;
    if (match.voters) match.board.add(match.voters, pointsOf);
    match.played.push({ round, picks, ...results, winner });
    root.dataset.phase = 'verdict';
    drawScore();
    for (const side of ['you', 'chat']) $(`[data-card="${side}"]`).classList.add(winner === side ? 'won' : winner === 'tie' ? 'even' : 'lost');
    show.stamp(winner === 'tie' ? 'Nobody takes it' : winner === 'chat' ? 'Chat takes it' : `${streamer() === 'You' ? 'You take' : `${streamer()} takes`} it`, winner === 'tie' ? 'no' : 'extreme');
    if (winner !== 'tie') {
        sfx.win();
        sfx.roar();
        show.confetti(70);
        show.cameras(22);
    }
    // The viewer who had the best answer, and whether anybody listened.
    const ignored = best && best.points > Math.max(results.chat.points, results.you.points);
    const kind = ignored ? 'ignored' : !picks.chat ? 'silent' : winner !== 'tie' ? winner : results.you.points ? 'tie' : 'cooked';
    const [nearest] = closest(engine, models[round.arena], round.slug, round.arena, match.before, 1);
    const closer = nearest && nearest.points > Math.max(results.you.points, results.chat.points, best?.points || 0);
    const small = [
        best && !ignored && (best.slug === picks.chat ? `<b>${esc(best.name)}</b> said ${esc(animals.get(best.slug).n)} first` : `Best in chat: <b>${esc(best.name)}</b> with ${esc(animals.get(best.slug).n)}, ${resultFor(best.slug, round).hp} HP left`),
        closer && `Closest possible: ${esc(animals.get(nearest.slug).n)}, ${nearest.hp} HP left`
    ].filter(Boolean).join('<br>');
    $('[data-best]').innerHTML = `${ignored ? `<b>${esc(best.name)}</b> said <strong>${esc(animals.get(best.slug).n)}</strong>, ${resultFor(best.slug, round).hp} HP left. ` : ''}${esc(lineFor(kind))}${small ? `<span>${small}</span>` : ''}`;
    const { over: finished } = score(match.played);
    const next = $('[data-next]');
    next.textContent = finished ? 'See who won' : 'Next round';
    $('[data-after]').hidden = false;
    next.focus({ preventScroll: true });
}

/* ---------------------------------------------------------------- the match */

const pressed = () => new Promise((resolve) => $('[data-next]').addEventListener('click', () => { sfx.select(); resolve(); }, { once: true }));

async function play(typed) {
    const seed = Math.floor(Math.random() * 1e6);
    match = { seed, typed, rounds: dealForChat(seed, pools, dayNumber(Date.now())), used: new Map(), board: makeBoard(), played: [], voters: null, top: null, now: {}, before: [] };
    const seconds = Number(root.querySelector('[name="seconds"]:checked').value);
    const size = () => { const { size: people } = match.board; return people >= 200 ? '200+' : people >= 50 ? '50-199' : people >= 10 ? '10-49' : people ? '1-9' : '0'; };
    measure('vs_chat_start', { chat: typed ? 'typed' : 'twitch' });
    sfx.go();
    for (const { slug } of match.rounds) new Image().src = animals.get(slug).i;
    do {
        const round = match.rounds[match.played.length];
        Object.assign(match, { voters: null, top: null, now: {}, before: [...match.used.keys()] });
        const chat = await take('chat', round, seconds, typed || ['off', 'ended'].includes(twitchState));
        match.now.chat = chat;
        if (chat) match.used.set(chat, 'chat');
        const you = await take('you', round, YOUR_SECONDS, true);
        if (you) match.used.set(you, 'you');
        panel('duel');
        $('[data-ask]').innerHTML = `Who <b>barely</b> beats a${/^[aeiou]/i.test(animals.get(round.slug).n) ? 'n' : ''} ${esc(animals.get(round.slug).n)}${round.arena === 'water' ? ' underwater' : ''}?`;
        $('[data-after]').hidden = true;
        drawCard('chat', chat);
        drawCard('you', you);
        toTop();
        const chats = await bout('chat', chat, round);
        const yours = await bout('you', you, round, chats);
        verdict(round, { chat, you }, { chat: chats, you: yours });
        await pressed();
    } while (!score(match.played).over);
    const end = score(match.played);
    measure('vs_chat_finish', { chat: typed ? 'typed' : 'twitch', winner: end.winner, rounds: match.played.length, people: size() });
    over(end);
}

function over(end) {
    screen('over');
    root.dataset.arena = 'land';
    toTop();
    const name = streamer();
    $('[data-title]').textContent = end.winner === 'tie' ? 'Nobody wins' : end.winner === 'chat' ? 'Chat wins' : name === 'You' ? 'You win' : `${name} wins`;
    $('[data-final]').innerHTML = `<small>${esc(name)}</small> <span class="you">${end.you}</span> : <span class="chat">${end.chat}</span> <small>Chat</small>`;
    const why = whyText(end, name);
    $('[data-why]').hidden = !why;
    $('[data-why]').textContent = why;
    const top = match.board.top(5);
    $('[data-top]').hidden = !top.length;
    $('[data-top]').innerHTML = top.map((player, index) => `<li><i>${index + 1}</i><span>${esc(player.name)}</span><b>${player.points}</b></li>`).join('');
    const cell = (side, { picks, winner, [side]: result }) => `<span${winner === side ? ' class="took"' : ''}>${side === 'chat' ? 'Chat' : esc(name)}: ${picks[side] ? esc(animals.get(picks[side]).n) : 'nobody'}<small>${result.end === 'win' ? `${result.hp} HP left` : LABELS[result.grade]}</small></span>`;
    $('[data-rows]').innerHTML = match.played.map((played) => `<li>${thumb(animals.get(played.round.slug), 46, 38)}${cell('you', played)}${cell('chat', played)}</li>`).join('');
    $('[data-status]').textContent = '';
    sfx.win();
    sfx.roar();
    $('[data-title]').focus({ preventScroll: true });
}

async function share() {
    const [top] = match.board.top(1);
    const words = `${shareText(score(match.played), streamer() === 'You' ? 'me' : streamer(), top)}\n${location.origin}/vs-chat`;
    try {
        await navigator.clipboard.writeText(words);
        $('[data-status]').textContent = 'Copied. Paste it anywhere.';
        measure('share', { method: 'copy', content_type: 'vs_chat' });
    } catch { $('[data-status]').textContent = words; }
}

/* ---------------------------------------------------------------- Twitch */

let twitchState = 'off';
const clientId = root.dataset.twitch;
const twitch = clientId ? makeTwitch({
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
    no: 'You said no on Twitch, so nothing is connected.', failed: 'Twitch didn’t answer. Try again.'
};
let note = '';
function drawIntro() {
    const on = twitchState === 'on';
    const ready = roster.length > 0;
    $('[data-ready]').hidden = !on;
    root.classList.toggle('connected', on);
    if (on) $('[data-channel]').textContent = channel.name;
    $('[data-connect]').hidden = !twitch || on || twitchState === 'connecting' || twitchState === 'lost';
    $('[data-leave]').hidden = !twitch?.signedIn;
    const button = $('[data-play]');
    button.disabled = !ready;
    button.classList.toggle('btn-gold', !twitch || on);
    $('[data-play-text]').textContent = stuck ? 'Try again' : !ready ? 'Loading…' : on || !twitch ? 'Start' : 'My chat isn’t on Twitch';
    if (stuck) button.disabled = false;
    // Twitch's own page says a game may "appear in chat as your user". This one can't: it only asks to read (twitch-chat.js).
    $('[data-note]').textContent = NOTES[twitchState] || NOTES[note] || (on ? '' : twitch ? 'We only read your chat. We never post.' : 'Read your chat and type in what most people say. Works on any site, or in a room full of people.');
}

/* ---------------------------------------------------------------- starting */

let stuck = false; // the animals could not be loaded, or are taking too long
const retry = () => { stuck = true; drawIntro(); };
$('[data-play]').addEventListener('click', () => { if (stuck) location.reload(); else play(twitchState !== 'on'); });
$('[data-again]').addEventListener('click', () => play(match.typed || twitchState !== 'on'));
$('[data-share]').addEventListener('click', share);
$('[data-connect]').addEventListener('click', () => twitch.signIn().catch(() => { note = 'failed'; drawIntro(); }));
$('[data-leave]').addEventListener('click', async () => { await twitch.leave(); twitchState = 'off'; channel = null; $('[data-heard]').replaceChildren(); drawIntro(); });
$('[data-lock]').addEventListener('click', () => { if (turn?.votes?.people) lockIn(); });
// Twitch is down, or the chat is on another site tonight: this turn is typed in by hand.
$('[data-typed]').addEventListener('click', () => {
    if (!turn?.votes) return;
    Object.assign(turn, { votes: null, seconds: YOUR_SECONDS, ends: Date.now() + YOUR_SECONDS * 1000 });
    askHere();
});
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
    // A second quick press was meant for the turn that just ended.
    if (!turn || Date.now() - turn.began < 400) return;
    const open = roster.filter((animal) => !blocked(animal.s));
    choose(open[Math.floor(Math.random() * open.length)].s);
});
const hurryUp = () => { skip = true; hurry?.(); };
$('[data-pit]').addEventListener('click', () => { if (root.dataset.phase === 'fight') hurryUp(); });
document.addEventListener('keydown', (event) => {
    if (root.dataset.phase !== 'fight' || event.repeat || ![' ', 'Enter', 'Escape'].includes(event.key) || event.target.closest('a, button, input, dialog')) return;
    event.preventDefault();
    hurryUp();
});

// A stalled connection never fails, it just never answers.
const patience = setTimeout(retry, 15000);
loadAnimalIndex().then((loaded) => {
    clearTimeout(patience);
    if (!loaded.length) throw new Error('No animals');
    roster = loaded;
    animals = new Map(roster.map((animal) => [animal.s, animal]));
    for (const animal of roster) {
        for (const arena of ['land', 'water']) if (canFight(animal, arena)) models[arena].set(animal.s, toModel(animal));
    }
    find = makeFinder(roster);
    stuck = false;
    drawIntro();
}).catch(retry);
if (twitch) twitch.arrive().then((answer) => {
    note = answer === 'no' || answer === 'failed' ? answer : '';
    if (twitch.signedIn) twitch.connect();
    drawIntro();
});
