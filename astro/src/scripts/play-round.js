import { afterRound } from './after-round.js';
import { blocked, watch } from './check-field.js';
import { ROUNDS, SECONDS, MAX_SCORE, LABELS, NOBODY, fight, rankFor, totalOf } from '../lib/extreme-diff.mjs';
import { guestPlace, medalPlace, standingLine } from '../lib/own-round.mjs';
import { guestLine } from '../lib/own-guest.mjs';
import { askAbout } from '../lib/barely.mjs';
import { PRIZE } from '../lib/prize.mjs';
import { friendEffect, prepareFriendEnd } from './load-effects.js';
import { escapeHtml as esc } from './site.js';
import { makeArena, drawClock } from './extreme-diff-arena.js';
import { makePicker } from './extreme-diff-picker.js';
import { $, root, message, engine, device, remember, roster, photo, share, call, count } from './own-round.js';

const code = location.pathname.split('/')[2]?.toLowerCase();
const rated = JSON.parse(root.dataset.rated)[code];
const intro = $('[data-intro]');
const game = $('[data-game]');
const end = $('[data-end]');
const next = $('[data-next]');
const form = $('[data-name]');
const field = form.elements.namedItem('name');
watch(field);
const add = form.querySelector('button');
const retry = $('[data-retry]');
const arena = makeArena(root);
const picks = [];
const results = [];
let fights, models, bySlug, current, timer, played, practice;
let dropMedal, saving, queuedName;
const request = (action, fields) => call(action, { code, ...fields });

function problem(error, again) {
    if (error.why === 'gone') {
        intro.hidden = game.hidden = end.hidden = retry.hidden = true;
        $('[data-gone]').hidden = false;
        message.textContent = '';
        return;
    }
    message.textContent = error.message;
    retry.hidden = !again;
    retry.onclick = again;
}

const picker = makePicker(root, {
    blocked(slug) {
        if (slug === current.slug) return "That's who you're fighting";
        if (picks.includes(slug)) return 'Already fought';
        if (!models[current.arena].has(slug)) return current.arena === 'water' ? "Can't fight underwater" : "Can't fight on land";
        return '';
    },
    hint: () => 'Win with 1 HP left for 100 points.',
    look(animal) {
        arena.setFighter('you', animal, { maybe: Boolean(animal) });
        arena.setSizes(animal, bySlug.get(current.slug));
    },
    pick: send
});

function turn() {
    if (picks.length === ROUNDS - 1) prepareFriendEnd(practice);
    current = fights[picks.length];
    const foe = bySlug.get(current.slug);
    root.dataset.phase = 'pick';
    root.dataset.arena = current.arena;
    arena.calm();
    arena.faceOff(null, foe);
    $('[data-progress]').textContent = (practice ? 'Practice · ' : '') + 'Fight ' + (picks.length + 1) + ' of ' + ROUNDS + ' · ' + totalOf(results) + ' points';
    $('[data-ask]').textContent = askAbout(foe.n, current.arena);
    next.hidden = true;
    $('[data-pick]').hidden = false;
    picker.toTop();
    picker.open('Type any animal', { focus: !picker.touch() });
    const until = Date.now() + SECONDS * 1000;
    const tick = () => {
        const left = Math.max(0, until - Date.now());
        drawClock($('[data-clock]'), left, SECONDS);
        if (!left) send(picker.typed);
    };
    timer = setInterval(tick, 200);
    tick();
}

async function send(slug) {
    if (root.dataset.phase !== 'pick') return;
    clearInterval(timer);
    picker.close();
    root.dataset.phase = 'fight';
    $('[data-pick]').hidden = true;
    const { slug: foe, arena: place } = current;
    const result = slug ? fight(engine, models[place].get(slug), models[place].get(foe), place) : NOBODY;
    picks.push(slug);
    results.push(result);
    arena.faceOff(bySlug.get(slug), bySlug.get(foe));
    if (slug) await arena.brawl(result, code + ':' + picks.length);
    arena.announce(result);
    root.dataset.phase = 'verdict';
    const hp = result.end === 'win' ? ' · ' + result.hp + ' HP left' : '';
    $('[data-ask]').textContent = (slug ? LABELS[result.grade] : 'Time ran out') + hp + ' · +' + result.points;
    next.textContent = picks.length === ROUNDS ? 'See scores' : 'Next fight';
    next.hidden = false;
    next.focus({ preventScroll: true });
    if (picks.length === ROUNDS) finish();
}

function showEnd() {
    intro.hidden = game.hidden = true;
    root.dataset.phase = 'over';
    end.hidden = false;
    if (results.length) afterRound($('[data-rank]'));
    if (results.length) {
        dropMedal = friendEffect(end, totalOf(results));
        landMedal();
    }
    $('[data-result]').focus();
    picker.toTop();
}

function landMedal() {
    const place = $('.own-medal');
    if (!end.hidden && place && !$('[data-practice]').disabled) dropMedal?.(place);
}

function showName(needsName, preview = '') {
    form.hidden = !needsName;
    $('[data-preview]').textContent = preview;
    // One gold button at a time: first the name, then today's seven or a round of their own.
    for (const button of root.querySelectorAll('.own-actions a.btn')) {
        button.classList.toggle('btn-gold', !needsName);
        button.classList.toggle('btn-white', needsName);
    }
}

function drawTable({ rows, needsName, count = rows.length, place, guestPlace: preview }) {
    showName(needsName, needsName ? guestLine(preview ?? guestPlace(rows, totalOf(results)), count) : '');
    $('table').hidden = !rows.length;
    $('[data-standing]').textContent = needsName ? '' : standingLine(rows);
    const podium = !needsName && medalPlace(count, place, practice);
    const medal = podium ? `<span class="own-medal"><img src="${PRIZE['medal-' + podium].full}" width="108" height="108" alt=""></span>` : '';
    $('caption').textContent = (!needsName && place ? 'Your place: ' + place + ' of ' + count : count + ' played')
        + (count > 100 ? ' · Top 100' : '');
    const more = $('[data-more]');
    const draw = all => {
        const visible = all ? rows : rows.filter((row, index) => index < 10 || row.you);
        $('tbody').innerHTML = visible.map(row => {
            const animal = bySlug.get(row.animal);
            const rank = row.you && place > 10 ? '<small>Place ' + place + '</small>' : '';
            return `<tr class="${row.you ? 'mine' : ''}"><td>${row.you ? medal : ''}${esc(row.name)}${rank}${row.made ? '<small>made it</small>' : ''}</td>
                <td>${photo(animal)} ${esc(animal?.n || '')}</td><td>${row.score}</td></tr>`;
        }).join('');
        more.hidden = visible.length === rows.length;
        more.textContent = 'See ' + (rows.length - visible.length) + ' more';
    };
    more.onclick = () => draw(true);
    draw(false);
    landMedal();
}

async function addName(name) {
    add.disabled = true;
    try {
        if (!field.value) field.value = name;
        if (await blocked(field, name)) return;
        const data = await request('name', { name });
        remember({ name });
        drawTable(data);
        message.textContent = '';
    } catch (error) {
        problem(error);
        field.focus();
        field.select();
    } finally { add.disabled = false; }
}

async function scores(submit) {
    saving = true;
    retry.hidden = true;
    message.textContent = 'Loading scores...';
    // Honour an early tap, but let the first score finish saving before starting practice.
    const again = $('[data-practice]');
    let replay = false;
    again.disabled = !submit;
    again.onclick = () => { replay = true; again.disabled = true; };
    try {
        const data = await request(submit ? 'finish' : 'scores', submit ? { picks } : {});
        message.textContent = '';
        drawTable(data);
        played = data.played;
        again.textContent = played ? 'Play again for practice' : 'PLAY';
        if (!data.rows.length && !data.needsName) message.textContent = 'Nobody has played it yet';
        const name = queuedName ?? device.name;
        if (data.needsName && name !== undefined) await addName(name);
        queuedName = undefined;
    } catch (error) {
        problem(error, () => scores(submit));
    } finally {
        saving = false;
        add.disabled = queuedName !== undefined;
        again.onclick = play;
        again.disabled = !retry.hidden;
    }
    if (replay && retry.hidden && !end.hidden) play();
}

function finish() {
    count('own_finish');
    showName(!window.ABS_USER && !device.name && !practice);
    $('table').hidden = $('[data-more]').hidden = true;
    $('tbody').replaceChildren();
    $('[data-standing]').textContent = '';
    $('[data-practice]').textContent = 'Play again for practice';
    $('[data-result]').classList.add('xd-total');
    $('[data-result]').setAttribute('aria-label', totalOf(results) + ' / ' + MAX_SCORE);
    $('[data-result]').innerHTML = '<b data-total>' + totalOf(results) + '</b><small>/ ' + MAX_SCORE + '</small>';
    $('[data-strip]').innerHTML = results.map(({ grade, points }) =>
        `<li class="g-${grade}"><span class="visually-hidden">${LABELS[grade]}, ${points}</span></li>`).join('');
    $('[data-finish]').hidden = false;
    $('[data-rank]').textContent = rankFor(results).title + (practice ? ' · Practice. Your first score stays.' : '');
    // Whoever came by a friend's link meets the daily game here, while today's is still open (site.js knows).
    if (document.documentElement.classList.contains('daily-new')) {
        $('[data-today]').hidden = false;
        $('[data-again]').className = 'xd-link';
        $('[data-share]').after($('[data-again]'));
    }
    scores(true);
}

async function play() {
    retry.hidden = true;
    message.textContent = '';
    $('[data-play]').disabled = $('[data-practice]').disabled = true;
    try {
        ({ fights } = await request('play'));
        practice = played;
        count('own_play');
        picks.length = results.length = 0;
        end.hidden = intro.hidden = true;
        game.hidden = false;
        turn();
    } catch (error) { problem(error, play); }
    finally { $('[data-play]').disabled = $('[data-practice]').disabled = false; }
}

async function start() {
    retry.hidden = true;
    const [info, list] = await Promise.all([request('see'), roster(true)]);
    ({ bySlug, models } = list);
    picker.load(list.animals);
    message.textContent = '';
    played = info.played;
    $('[data-first]').innerHTML = photo(bySlug.get(info.first));
    $('[data-maker]').textContent = info.maker + ' made this round';
    $('[data-lead]').textContent = info.lead ? (info.lead.you ? 'You lead' : info.lead.name + ' leads') + ' with ' + info.lead.score + '.' : 'Nobody has played it yet';
    $('[data-scores]').hidden = !played && !info.made;
    // A button that already said what this is (/tier-list/feral-animal-survival) starts the first game by itself.
    if (location.hash === '#play' && !played) return play();
    intro.hidden = false;
}

next.onclick = () => picks.length === ROUNDS ? showEnd() : turn();
$('[data-play]').onclick = play;
$('[data-scores]').onclick = () => {
    $('[data-result]').textContent = 'First scores';
    showEnd();
    scores(false);
};
if (rated) [$('[data-again]').textContent, $('[data-again]').href] = rated;
else $('[data-again]').onclick = () => count('own_make_again');
$('[data-today]').onclick = () => count('own_today');
$('[data-share]').onclick = () => share(code, '7 animals. Can you beat them, but only barely?');
form.onsubmit = event => {
    event.preventDefault();
    if (add.disabled) return;
    const name = field.value.trim();
    if (saving || !retry.hidden) {
        queuedName = name;
        add.disabled = true;
        if (!saving) retry.click();
    } else addName(name);
};
function load() { start().catch(error => problem(error, load)); }
load();
