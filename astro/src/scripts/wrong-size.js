import { COUNTED } from '../lib/counted.mjs';
import { say as t, speak } from '../lib/tongue.mjs';
import { unitPair } from '../lib/unit-text.mjs';
import { gameLink } from './game-link.js';
import { inPhrases } from './ja-phrases.js';
import { FIRST, again, friend, ratio, result, roundOf, spoken, verdict } from '../lib/wrong-size.mjs';
import { feet, metres, personOf } from '../lib/line-up.mjs';
import { picture } from '../lib/size-html.mjs';
import { measure } from './analytics.js';
import { still } from './animal-arrives.js';
import { drawThree } from './daily-three.js';
import { makeStage } from './wrong-size-stage.js';
import { draw } from './wrong-size-picture.js';

const root = document.querySelector('[data-wrong-size]');
const get = (name) => root.querySelector(`[data-${name}]`);
const ja = root.dataset.arrival === 'ja_size';
const language = ja ? { tongue: 'ja' } : {};
if (ja) COUNTED.add('size_start_ja').add('size_finish_ja');
const list = JSON.parse(get('deck').textContent);
const box = get('stage'), stage = makeStage(box, ja && t);
const BEST = 'abs-wrong-size-best';
let best = 0, visited = false;
try {
    best = Number(localStorage.getItem(BEST)) || 0;
    visited = localStorage.getItem('abs-wrong-size-visited') === 'yes';
    localStorage.setItem('abs-wrong-size-visited', 'yes');
} catch { /* A private round works without storage. */ }

let dare;
let code, round, results, sum, factor, file, words, link;
const asking = () => root.dataset.phase === 'ask';
const topOfGame = () => {
    root.closest('main').scrollTop = 0;
    window.scrollTo(0, 0);
};
function ask() {
    const index = results.length, { one, factor: start } = round[index];
    factor = start;
    get('count').textContent = t('{n} of 5', { n: index + 1 });
    get('total').textContent = ja ? t('{sum} points', { sum }) : `${sum} points`;
    const line = t('This {animal} is the wrong size. Fix it.', { animal: ja ? one.name : spoken(one.name) });
    if (ja) inPhrases(get('title'), line);
    else get('title').textContent = line;
    get('hint').textContent = t('drag up or down');
    get('dare').hidden = !dare || index !== 0;
    if (dare) get('dare').textContent = t('A friend got {points} of 500. Beat that.', dare);
    get('next').hidden = true;
    for (const name of ['minus', 'plus', 'submit']) get(name).hidden = false;
    root.dataset.phase = 'ask';
    stage.show(one, start);
    const next = round[index + 1]?.one;
    if (next) new Image().src = picture(next, next.widths.at(-1));
}

function start(which) {
    code = which;
    round = roundOf(code, list);
    results = [];
    sum = 0;
    file = null;
    get('status').textContent = '';
    get('end').hidden = true;
    if (!ja) get('score-offer').hidden = true;
    get('controls').hidden = false;
    get('count').hidden = false;
    ask();
}

const fingers = new Map();
let hold;
function stop() {
    clearTimeout(hold);
    fingers.clear();
}
const metric = cm => metres(cm).replace(' ', '');
function describe(one, factor, like) {
    const animal = one.name, other = like?.s === 'person' ? t('Person') : like?.name;
    const part = t(one.up ? 'tall standing up' : one.label);
    const line = like ? t(one.kind === 'tall' ? 'You made it as tall as {other}.' : 'You made it as long as {other}.', { other }) : '';
    const caption = like ? t('I made {animal} as big as {other}.', { animal, other }) : t('I made {animal} this big.', { animal });
    const post = like ? caption : t('I made {animal} {size} {part}.', { animal, part, size: metric(one.cm * factor) });
    return { line, caption, post };
}

async function submit() {
    if (!asking()) return;
    stop();
    root.dataset.phase = 'moving';
    if (!results.length) measure('size_start', { game: dare ? 'friend' : 'own', ...language });
    const { one } = round[results.length];
    const answer = result(one, factor, list, ja && describe);
    results.push(answer);
    await stage.answer();
    if (results.at(-1) !== answer) return;
    root.dataset.phase = 'answer';
    if (ja) get('title').textContent = one.name + '：' + t(one.up ? 'tall standing up' : one.label) + metric(one.cm);
    else {
        get('title').innerHTML = unitPair({ metric: metres(one.cm), imperial: feet(one.cm) }, 'paren', one.label + (one.up ? ' standing up' : ''));
        get('title').prepend(one.name + ': ');
    }
    get('hint').textContent = answer.line;
    for (const name of ['minus', 'plus', 'submit']) get(name).hidden = true;
    get('next').hidden = false;
    get('next').focus({ preventScroll: true });
    const before = sum;
    sum += answer.score;
    const began = performance.now();
    function count(now) {
        if (root.dataset.phase !== 'answer' || results.at(-1) !== answer) return;
        const share = still.matches || !answer.score ? 1 : Math.min(1, Math.max(0, now - began) / 360);
        const earned = Math.round(share * answer.score);
        get('total').textContent = ja ? t('+{earned} · {sum} points', { earned, sum: before + earned }) : `+${earned} · ${before + earned} points`;
        if (share < 1) requestAnimationFrame(count);
    }
    count(began);
}
function next() {
    if (root.dataset.phase !== 'answer') return;
    if (results.length === round.length) finish();
    else {
        ask();
        get('submit').focus({ preventScroll: true });
    }
    topOfGame();
}

function finish() {
    document.body.classList.remove('on-air');
    root.dataset.phase = 'end';
    get('controls').hidden = get('count').hidden = get('dare').hidden = true;
    get('end').hidden = false;
    get('total').textContent = t('{sum} of 500', { sum });
    const worst = results.reduce((a, b) => ratio(a.factor) >= ratio(b.factor) ? a : b);
    get('title').textContent = ja ? worst.caption : 'You ' + worst.caption;
    get('hint').textContent = t(verdict(sum));
    stage.show(worst.one, worst.factor, personOf());
    get('results').replaceChildren(...results.map(({ one, score }) => {
        const item = document.createElement('li'), points = document.createElement('strong');
        const img = new Image();
        img.alt = '';
        img.src = picture(one, one.widths[0]);
        points.textContent = '+' + (ja ? t('{sum} points', { sum: score }) : score);
        item.append(img, one.name, points);
        return item;
    }));
    best = Math.max(best, sum);
    try { localStorage.setItem(BEST, String(best)); } catch { /* Kept in memory. */ }
    get('best').textContent = t('Best on this device: {best} of 500.', { best }) + (dare ? ' ' + t('Your friend got {points}.', dare) : '');
    if (ja) {
        const scores = results.map(r => r.score);
        // A named comparison makes more sense in a text-only post than “this big”.
        const miss = results.filter(r => r.line).sort((a, b) => ratio(b.factor) - ratio(a.factor))[0] || worst;
        import('./post-on-x.js').then(({ offerSmallPost }) => {
            if (results.includes(worst)) offerSmallPost(get('send'), 'size', scores, miss.post);
        });
    } else drawThree();
    measure('size_finish', { points: sum, ...language });
    gameLink(get('best'), {
        game: 'size', code, factors: results.map(r => r.factor)
    }, { scores: results.map(r => r.score), off: results.reduce((sum, r) => sum + Math.abs(r.factor - 1), 0) });
    words = ja ? worst.post + t('{sum} of 500', { sum }) : `I ${worst.caption} ${sum} of 500. Your turn:`;
    link = `${location.origin}${ja ? '/ja' : ''}/wrong-size#beat-${sum}-${code}`;
    // Prepare before the tap. Safari needs the original user gesture to send a file.
    get('send').disabled = get('save').disabled = true;
    draw(worst, ja && t).catch(() => null).then((image) => {
        if (!results.includes(worst)) return;
        file = image;
        get('send').disabled = false;
        get('save').disabled = !file;
        if (!file) get('status').textContent = t('The picture didn’t load. You can still send the link.');
    });
    get('again').focus({ preventScroll: true });
}

function change(to) {
    if (asking()) factor = stage.change(to);
}
const distance = () => {
    const [a, b] = fingers.values();
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
};
box.addEventListener('pointerdown', (event) => {
    if (!asking() || event.button !== 0 || fingers.size >= 2) return;
    document.body.classList.add('on-air');
    if (event.isTrusted) box.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
});
box.addEventListener('pointermove', (event) => {
    const previous = fingers.get(event.pointerId);
    if (!previous) return;
    const old = fingers.size === 2 ? distance() : 0;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    change(factor * (old ? distance() / old : 2 ** ((previous.y - event.clientY) / 90)));
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) box.addEventListener(type, (event) => fingers.delete(event.pointerId));
box.addEventListener('wheel', (event) => {
    if (!asking()) return;
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.clientHeight : 1);
    change(factor * 2 ** (-pixels / 360));
}, { passive: false });

for (const name of ['minus', 'plus']) {
    const button = get(name), direction = name === 'plus' ? 1 : -1;
    const step = (amount) => change(factor * (1 + direction * amount));
    button.addEventListener('pointerdown', (event) => {
        if (!asking() || event.button !== 0) return;
        clearTimeout(hold);
        if (event.isTrusted) button.setPointerCapture(event.pointerId);
        step(.03);
        let times = 0;
        function repeat() {
            step(Math.min(.12, .03 + times++ * .005));
            hold = setTimeout(repeat, 65);
        }
        hold = setTimeout(repeat, 380);
    });
    for (const type of ['lostpointercapture', 'pointerup', 'pointercancel']) button.addEventListener(type, () => clearTimeout(hold));
    button.addEventListener('click', (event) => { if (!event.detail) step(.03); });
    button.addEventListener('contextmenu', (event) => event.preventDefault());
}
window.addEventListener('blur', stop);
document.addEventListener('visibilitychange', stop);
document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.target.closest('input, textarea, select, a, [contenteditable], dialog, .sheet')) return;
    if (event.target !== document.body && !root.contains(event.target)) return;
    if (event.key === 'Enter' && (asking() || root.dataset.phase === 'answer')) {
        event.preventDefault();
        if (!event.repeat) { if (asking()) submit(); else next(); }
    } else if (asking() && /^Arrow(Up|Down|Left|Right)$/.test(event.key)) {
        event.preventDefault();
        change(factor * (1 + (/Up|Right/.test(event.key) ? 1 : -1) * (event.shiftKey ? .1 : .02)));
    }
});
get('submit').addEventListener('click', submit);
get('next').addEventListener('click', next);
get('again').addEventListener('click', () => {
    dare = null;
    start(again(code));
    topOfGame();
    get('submit').focus({ preventScroll: true });
});

get('send').addEventListener('click', async () => {
    const message = { files: [file], text: words, url: link };
    try {
        if (file && navigator.share && navigator.canShare?.(message)) {
            await navigator.share(message);
            measure('share', { method: 'native', content_type: 'wrong_size', ...language });
            return;
        }
    } catch (error) { if (error?.name === 'AbortError') return; }
    try {
        await navigator.clipboard.writeText(words + ' ' + link);
        measure('share', { method: 'copy', content_type: 'wrong_size', ...language });
        get('status').textContent = t('Copied. Paste it to a friend.');
    } catch { get('status').textContent = words + ' ' + link; }
});
get('save').addEventListener('click', () => {
    if (!file) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    measure('share', { method: 'save', content_type: 'wrong_size', ...language });
});
function openFriend() {
    const sent = friend(location.hash);
    if (!sent) return false;
    stop();
    dare = sent;
    history.replaceState(history.state, '', location.pathname + location.search);
    start(dare.code);
    topOfGame();
    return true;
}
function ready() {
    window.addEventListener('hashchange', openFriend);
    if (!openFriend()) start(visited ? again() : FIRST);
}
if (ja) {
    import('../../../data/tongues/small/ja.json').then(({ default: lines }) => {
        speak('ja', { lines });
        ready();
    }).catch(() => { get('hint').textContent = document.querySelector('[data-player-chip]').dataset.offline; });
} else ready();
