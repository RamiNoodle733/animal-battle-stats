import { bravest, bucket, comparison, greeting, post, reply, rounds, score, tooBrave } from '../lib/ja-beat.mjs';
import { measure } from './analytics.js';
import { inPhrases } from './ja-phrases.js';
import { offerBeatPost } from './post-on-x.js';
import { sfx } from './sfx.js';

const root = document.querySelector('[data-ja-beat]');
const $ = selector => root.querySelector(selector);
const deck = rounds(JSON.parse(root.dataset.pool));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pair = $('[data-pair]');
const photo = $('[data-photo]');
const speech = $('[data-says]');
const share = $('[data-share]');
const poll = $('[data-poll]');
const compare = $('[data-compare]');
const top = () => { root.closest('.screen').scrollTop = 0; };
let hand, results, words, others, frame;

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

function stand() {
    const index = results.length;
    const a = hand[index];
    pair.style.setProperty('--w', a.w);
    pair.style.setProperty('--h', a.h);
    photo.toggleAttribute('data-turned', !a.left);
    const img = pictureOf(a);
    if (photo.firstElementChild !== img) photo.replaceChildren(img);
    $('[data-name]').textContent = a.n;
    $('[data-kg]').textContent = a.kg.toLocaleString('ja-JP') + ' kg';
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
    if (!results.length) measure('ja_beat_start', { tongue: 'ja' });
    const answer = { animal: hand[results.length], yes };
    results.push(answer);
    if (results.length === 10) askOthers();
    speech.textContent = reply(answer);
    if (yes) sfx.hit(); else sfx.whoosh();
    if (!still) {
        const move = yes ? 'translateX(12%) rotate(5deg)' : 'translateY(-5%) rotate(-4deg)';
        $('[data-you]').animate([{ transform: 'none' }, { transform: move }, { transform: 'none' }], 250);
        speech.animate([{ scale: .85 }, { scale: 1.08 }, { scale: 1 }], 200);
    }
    setTimeout(results.length === hand.length ? finish : stand, 450);
}

// How sure of themselves everybody else was (edge/tally.mjs). Asked once a visit and before the end, so the line is there when the number lands.
function askOthers() {
    return others ||= (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        try {
            const response = await fetch('/api/tally?beat', { signal: controller.signal });
            return response.ok ? (await response.json()).days : {};
        } catch { return {}; } // offline, slow or unavailable
        finally { clearTimeout(timer); }
    })();
}

// YouGov's page has no total for these, so their number stays away until its source is found.
const unsourced = ['bald-eagle', 'chimpanzee', 'king-cobra', 'kangaroo', 'gray-wolf', 'saltwater-crocodile'];

async function compareWithOthers(percent) {
    const round = results;
    const days = await askOthers();
    if (results !== round) return; // the next round has begun
    let above = null;
    try { above = comparison(days, percent); } catch { /* not our numbers */ }
    if (above !== null) {
        inPhrases(compare, 'あなたより過信している人は、100人中' + above + '人。');
        compare.hidden = false;
        return;
    }
    const asked = bravest(results).find(a => a.poll);
    if (!asked || unsourced.includes(asked.s)) return;
    const source = Object.assign(document.createElement('span'), { className: 'phrase', textContent: '（YouGov、2021年）' });
    poll.replaceChildren('アメリカ人の' + asked.poll.percent + '%が「素手で' + asked.poll.name + 'に勝てる」と回答。', source);
    poll.hidden = false;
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
    answer.textContent = yes ? '勝てる気がする' : '無理';
    const wins = document.createElement('strong');
    wins.textContent = '100回戦って' + animal.wins + '勝';
    entry.append(img, name, answer, wins);
    if (tooBrave({ animal, yes })) {
        const mark = document.createElement('small');
        mark.textContent = '過信';
        entry.append(mark);
    }
    return entry;
}

function finish() {
    root.dataset.phase = 'end';
    const result = score(results);
    measure('ja_beat_finish', { tongue: 'ja', score: result.percent });
    measure('ja_beat_p' + bucket(result.percent), { tongue: 'ja' });
    $('[data-play]').hidden = true;
    $('[data-end]').hidden = false;
    inPhrases($('[data-count]'), '勝てない' + result.hard + '匹のうち、' + result.over + '匹に勝てる気がしていました。');
    inPhrases($('[data-line]'), result.line);
    $('[data-rows]').replaceChildren(...[...results].sort((a, b) => tooBrave(b) - tooBrave(a)).map(row));
    $('[role="status"]').textContent = '';
    $('textarea').hidden = poll.hidden = compare.hidden = true;
    words = post(results);
    offerBeatPost(share, words);
    top();
    reveal(result);
    compareWithOthers(result.percent);
    $('[data-again]').focus({ preventScroll: true });
}

for (const button of root.querySelectorAll('[data-pick]')) {
    button.addEventListener('keydown', event => { if (event.repeat) event.preventDefault(); });
    button.addEventListener('click', () => choose(button.dataset.pick === 'yes'));
}
$('[data-again]').addEventListener('click', start);
share.addEventListener('click', async () => {
    const url = location.origin + location.pathname;
    measure('share', { tongue: 'ja', content_type: 'ja_beat' });
    try { await navigator.share({ text: words, url }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    const text = words + '\n' + url;
    try {
        await navigator.clipboard.writeText(text);
        $('[role="status"]').textContent = 'コピーしました。';
    } catch {
        const area = $('textarea');
        area.hidden = false;
        area.value = text;
        area.select();
    }
});
start();
