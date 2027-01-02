import { COUNTED } from '../lib/counted.mjs';
import { beatGame, bucket, comparison, fill, handOf, rounds, tooBrave } from '../lib/ja-beat.mjs';
import { measure } from './analytics.js';
import { inPhrases } from './ja-phrases.js';
import { offerBeatPost } from './post-on-x.js';
import { sfx } from './sfx.js';

const root = document.querySelector('[data-ja-beat]');
const tongue = document.documentElement.lang;
const content_type = root.dataset.arrival;
const copy = JSON.parse(root.dataset.words);
const counted = JSON.parse(root.dataset.counts);
const { greeting, reply, score, post } = beatGame(copy);
for (const step of ['start', 'finish', ...Array.from({ length: 11 }, (_, i) => 'p' + i * 10)]) COUNTED.add(content_type + '_' + step);
const $ = selector => root.querySelector(selector);
const deck = rounds(JSON.parse(root.dataset.pool));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pair = $('[data-pair]');
const photo = $('[data-photo]');
const speech = $('[data-says]');
const share = $('[data-share]');
const compare = $('[data-compare]');
const top = () => { root.closest('.screen').scrollTop = 0; };
let hand, results, words, frame;

// Every animal brings its own picture. On a slow phone the place stays empty for
// a moment, and the last animal never stands under the next one's name.
const pictures = new Map();
function pictureOf(a) {
    if (!pictures.has(a.s)) {
        const img = new Image();
        img.alt = '';
        img.style.cssText = a.place;
        img.src = a.m;
        pictures.set(a.s, img);
    }
    return pictures.get(a.s);
}

// Keep the digits and trailing percent sign together even at the start of a right-to-left line.
function mixed(node, text) {
    if (tongue !== 'ar') { node.textContent = text; return; }
    node.replaceChildren(...text.split(/(\d[\d,.]*%?)/).map((part, i) => i % 2
        ? Object.assign(document.createElement('bdi'), { dir: 'ltr', textContent: part }) : part));
}

function stand() {
    const index = results.length;
    const a = hand[index];
    pair.style.setProperty('--w', a.w);
    pair.style.setProperty('--h', a.h);
    photo.toggleAttribute('data-turned', !a.left);
    const img = pictureOf(a);
    if (photo.firstElementChild !== img) photo.replaceChildren(img);
    $('[data-name]').textContent = a.n;
    mixed($('[data-kg]'), fill(copy.kg, { n: a.kg.toLocaleString('en-US') }));
    $('[data-progress]').textContent = index + 1 + '/' + hand.length;
    speech.textContent = greeting(a.s);
    root.dataset.phase = 'ask';
    if (index && !still) {
        $('[data-them]').animate([{ transform: 'translateX(46cqw)' }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
        // It walks in, then it says something.
        speech.animate([{ scale: 0 }, { scale: 0, offset: .6 }, { scale: 1 }], 360);
    }
    hand.slice(index + 1, index + 4).forEach(pictureOf);
}
function start() {
    cancelAnimationFrame(frame);
    hand = deck.next().value;
    pictures.clear();
    if (!results) pictures.set(hand[0].s, photo.firstElementChild); // the page came with this one
    results = [];
    $('[data-end]').hidden = true;
    $('[data-play]').hidden = false;
    stand();
    top();
}

function choose(yes) {
    if (root.dataset.phase !== 'ask') return;
    root.dataset.phase = 'reply';
    if (!results.length) measure(content_type + '_start', { tongue });
    const answer = { animal: hand[results.length], yes };
    results.push(answer);
    speech.textContent = reply(answer);
    if (yes) sfx.hit(); else sfx.whoosh();
    if (!still) {
        const move = yes ? 'translateX(12%) rotate(5deg)' : 'translateY(-5%) rotate(-4deg)';
        $('[data-you]').animate([{ transform: 'none' }, { transform: move }, { transform: 'none' }], 250);
        speech.animate([{ scale: .85 }, { scale: 1.08 }, { scale: 1 }], 200);
    }
    setTimeout(results.length === hand.length ? finish : stand, 450);
}

function reveal({ percent, stamp }) {
    const total = $('[data-total]');
    const seal = $('[data-stamp]');
    seal.hidden = true;
    seal.textContent = stamp;
    const start = performance.now();
    function tick() {
        const t = still ? 1 : Math.min(1, (performance.now() - start) / 540);
        total.textContent = Math.round(percent * (1 - (1 - t) ** 3));
        if (t < 1) { frame = requestAnimationFrame(tick); return; }
        seal.hidden = false;
        if (!still) seal.animate([{ scale: 1.7, opacity: .1 }, { scale: .94 }, { scale: 1 }], 220);
        sfx.impact();
    }
    tick();
}

function row({ animal, yes }) {
    const entry = document.createElement('li');
    const img = new Image();
    img.src = animal.i;
    img.alt = '';
    const name = document.createElement('b');
    name.textContent = animal.n;
    const answer = document.createElement('span');
    answer.textContent = yes ? copy.row_yes : copy.row_no;
    const wins = document.createElement('strong');
    mixed(wins, fill(copy.row_wins, animal));
    entry.append(img, name, answer, wins);
    if (tooBrave({ animal, yes })) {
        const mark = document.createElement('small');
        mark.textContent = copy.row_mark;
        entry.append(mark);
    }
    return entry;
}

// Who trusts themselves with which of the first twelve. Once for each browser, and nothing about who (docs/ja-beat.md).
function firstHand() {
    const bits = handOf(results);
    try {
        if (!bits || localStorage.getItem('abs:hand')) return '';
        localStorage.setItem('abs:hand', '1');
    } catch { return ''; }
    return tongue + '_hand_' + bits;
}

function finish() {
    root.dataset.phase = 'end';
    const result = score(results);
    measure(content_type + '_finish', { tongue, score: result.percent }, firstHand());
    measure(content_type + '_p' + bucket(result.percent), { tongue });
    $('[data-play]').hidden = true;
    $('[data-end]').hidden = false;
    inPhrases($('[data-count]'), copy.count.map(line => fill(line, result)));
    inPhrases($('[data-line]'), result.line);
    $('[data-rows]').replaceChildren(...[...results].sort((a, b) => tooBrave(b) - tooBrave(a)).map(row));
    $('[role="status"]').textContent = '';
    $('textarea').hidden = true;
    const above = comparison(counted.days, result.percent, counted.lang);
    compare.hidden = above === null;
    if (above !== null) {
        const line = fill(copy.compare, { n: above });
        if (tongue === 'ja') inPhrases(compare, line);
        else mixed(compare, line);
    }
    words = post(results, above);
    offerBeatPost(share, words, tongue, copy.post);
    top();
    reveal(result);
    $('[data-again]').focus({ preventScroll: true });
}

for (const button of root.querySelectorAll('[data-pick]')) {
    button.addEventListener('keydown', event => { if (event.repeat) event.preventDefault(); });
    button.addEventListener('click', () => choose(button.dataset.pick === 'yes'));
}
$('[data-again]').addEventListener('click', start);
$('[data-follow]').addEventListener('click', () => measure(tongue + '_follow', { tongue, content_type }));
share.addEventListener('click', async () => {
    const url = location.origin + location.pathname;
    measure('share', { tongue, content_type });
    try { await navigator.share({ text: words, url }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    const text = words + '\n' + url;
    try {
        await navigator.clipboard.writeText(text);
        $('[role="status"]').textContent = copy.copied;
    } catch {
        const area = $('textarea');
        area.hidden = false;
        area.value = text;
        area.select();
    }
});
start();
