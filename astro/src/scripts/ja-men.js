import { COUNTED } from '../lib/counted.mjs';
import { blows, LABELS, totalOf } from '../lib/extreme-diff.mjs';
import { digits, number, post, remarks, rounds, score } from '../lib/ja-men.mjs';
import { crowd as crowdOf, standing } from '../lib/ja-men-crowd.mjs';
import { heavy, speak } from '../lib/tongue.mjs';
import { makeShow, still } from './extreme-diff-show.js';
import { measure } from './analytics.js';
import { offerMenPost } from './post-on-x.js';
import { sfx } from './sfx.js';

COUNTED.add('ja_men_start').add('ja_men_finish');

speak('ja');
const root = document.querySelector('[data-ja-men]');
const $ = selector => root.querySelector(selector);
const pool = JSON.parse(root.dataset.pool);
const crowd = JSON.parse($('[data-chat]').dataset.crowd);
const deck = rounds(pool);
const show = makeShow(root);
const input = $('input');
const form = $('form');
const live = $('.men-live');
const result = $('.men-result');
const end = $('.men-end');
const share = $('[data-share]');
const pickOne = list => list[Math.floor(Math.random() * list.length)];
const people = $('[data-side="you"] img');
const alone = people.getAttribute('src');
let there = 1;
let opponents, results, animal, skip;

function top() {
    root.closest('.screen').scrollTop = 0;
}
// The people who were typed come in.
function gather(n) {
    const now = standing(n);
    if (now === there) return;
    there = now;
    const next = new Image();
    next.src = now === 1 ? alone : 'data:image/svg+xml,' + encodeURIComponent(crowdOf(n));
    const come = () => { if (there === now) arrive(next.src, now > 1); };
    next.decode().then(come, come); // drawn before they walk in
}
function arrive(picture, run) {
    people.src = picture;
    if (!still && run) people.parentElement.animate([{ transform: 'translateX(-28%) scale(.94)', opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,1.25,.4,1)' });
}
function type() {
    const value = digits(input.value);
    if (input.value !== value) input.value = value;
    gather(Number(value) || 1);
    $('[type="submit"]').disabled = !value;
    $('[data-tag="you"] b').textContent = '人間 ×' + (value ? number(Number(value)) : '?');
}
function ask() {
    root.dataset.phase = 'ask';
    animal = opponents[results.length];
    show.reset();
    for (const side of ['you', 'them']) show.health(side, 100);
    $('[data-progress]').textContent = (results.length + 1) + '/5';
    $('[data-name]').textContent = $('[data-tag="them"] b').textContent = animal.n;
    $('[data-tag="them"] small').textContent = heavy(animal.w);
    const photo = $('[data-side="them"] img');
    photo.parentElement.classList.toggle('mirror', animal.mirror);
    photo.src = animal.m;
    input.value = '';
    type();
    result.hidden = true;
    form.hidden = false;
    top();
    if (results.length) show.enter('them');
    const next = opponents[results.length + 1];
    if (next) new Image().src = next.m;
}
function start() {
    opponents = deck.next().value;
    results = [];
    end.hidden = true;
    $('[data-play]').hidden = false;
    ask();
}

function reveal(fight, comment) {
    const { end, pick, hp, points, grade } = fight;
    const { need, n, i } = animal;
    root.dataset.phase = 'result';
    live.hidden = true;
    result.hidden = false;
    $('[data-line]').textContent = (end === 'win' ? number(pick) + '人の勝ち。' : n + 'の勝ち、') + '残り' + hp + ' HP';
    $('[data-points]').className = 'g-' + grade;
    $('[data-points]').textContent = points + '点';
    $('[data-short]').textContent = end === 'loss' && pick * 10 >= need * 7 ? 'あと' + number(need - pick) + '人いれば勝てた。' : '';
    $('[data-needed]').textContent = number(need);
    $('[data-comment] img').src = i;
    $('[data-comment] span').textContent = comment;
    show.stamp(end === 'loss' ? '撃沈' : LABELS[grade], grade);
    $('[data-next]').textContent = results.length === opponents.length ? '結果を見る' : '次';
    if (end === 'loss') sfx.lose();
    else {
        sfx.impact();
        if (points === 100) {
            show.confetti(36);
            sfx.roar();
        }
    }
    top();
    $('[data-next]').focus({ preventScroll: true });
}

function fight(pick) {
    if (!results.length) measure('ja_men_start', { tongue: 'ja' });
    const round = score(animal, pick);
    results.push(round);
    const [before, after] = remarks(round);
    const steps = blows(round, animal.s + ':' + pick);
    const winner = round.end === 'win' ? 'you' : 'them';
    const loser = show.other(winner);
    root.dataset.phase = 'fight';
    input.blur();
    form.hidden = true;
    live.hidden = false;
    top();
    const timers = [];
    const at = (ms, run) => timers.push(setTimeout(run, ms));
    function finish() {
        timers.forEach(clearTimeout);
        skip = null;
        show.reset();
        show.health(loser, 0);
        show.health(winner, round.hp);
        // On narrow phones a full-height silhouette tipped sideways would leave the arena.
        const side = show.sides[loser];
        show.finish(loser, side.querySelector('img').offsetHeight > side.clientWidth ? 'flat' : 'fall');
        show.won(winner);
        reveal(round, after);
    }
    if (still) {
        show.speak(before);
        skip = finish;
        at(950, finish);
        return;
    }
    const watchers = pool.filter(a => a !== animal);
    const chat = beat => {
        const who = pickOne(watchers);
        show.post({ img: who.i, name: who.n, text: pickOne(crowd[beat]) });
    };
    skip = finish;
    $('[data-skip]').focus({ preventScroll: true });
    show.speak(before);
    chat(0);
    sfx.whoosh();
    at(920, () => show.speak(''));
    let previous = { you: 100, them: 100 };
    steps.forEach((step, index) => {
        const last = index === steps.length - 1;
        const time = 970 + index * 560;
        at(time, () => {
            if (steps.length === 1) show.charge(winner);
            else {
                show.lunge('you');
                show.lunge('them');
            }
        });
        at(time + 325, () => {
            if (last) sfx.crit(); else sfx.hit();
            show.impact(last ? 1.5 : .8);
            for (const side of ['you', 'them']) {
                const hit = previous[side] - step[side];
                if (hit > 0) show.damage(side, hit);
                show.health(side, step[side]);
            }
            previous = step;
            chat(1);
        });
    });
    const final = 1530 + (steps.length - 1) * 560;
    at(final, () => { sfx.ko(); chat(2); });
    at(final + 550, finish);
}

function summary() {
    root.dataset.phase = 'end';
    $('[data-play]').hidden = true;
    end.hidden = false;
    const total = totalOf(results);
    $('[data-total]').textContent = total;
    const rows = $('tbody');
    rows.replaceChildren();
    for (const { animal, pick, points, grade } of results) {
        const row = rows.insertRow();
        const photo = new Image();
        photo.src = animal.i;
        photo.alt = animal.n;
        row.insertCell().append(photo);
        row.insertCell().textContent = number(pick);
        row.insertCell().textContent = number(animal.need);
        row.insertCell().textContent = points;
        row.className = 'g-' + grade;
    }
    $('[role="status"]').textContent = '';
    $('textarea').hidden = true;
    offerMenPost(share, post(results));
    measure('ja_men_finish', { tongue: 'ja', score: total });
    top();
    $('[data-again]').focus({ preventScroll: true });
}

let composing = false, ready = 0;
input.addEventListener('compositionstart', () => { composing = true; });
input.addEventListener('compositionend', () => {
    composing = false;
    ready = performance.now() + 50;
    type();
});
input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229 || composing || performance.now() < ready)) event.preventDefault();
});
input.addEventListener('input', () => { if (!composing) type(); });
for (const button of root.querySelectorAll('[data-pick]')) button.addEventListener('click', () => {
    input.value = button.dataset.pick;
    type();
});
form.addEventListener('submit', event => {
    event.preventDefault();
    if (root.dataset.phase !== 'ask' || composing || performance.now() < ready) return;
    type();
    if (input.value) fight(Number(input.value));
});
root.addEventListener('click', event => {
    if (event.target.closest('[data-pit], .men-live')) skip?.();
});
$('[data-next]').addEventListener('click', () => results.length === opponents.length ? summary() : ask());
$('[data-again]').addEventListener('click', start);
share.addEventListener('click', async () => {
    const text = post(results);
    const url = location.origin + location.pathname;
    measure('share', { tongue: 'ja', content_type: 'ja_men' });
    try { await navigator.share({ text, url }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    try {
        await navigator.clipboard.writeText(text + '\n' + url);
        $('[role="status"]').textContent = 'コピーしました。';
    } catch {
        const area = $('textarea');
        area.hidden = false;
        area.value = text + '\n' + url;
        area.select();
    }
});
start();
