import { calendarDay, latestDay } from '../../../lib/game-day.mjs';
import { newCode } from '../lib/again.mjs';
import { COUNTED } from '../lib/counted.mjs';
import { challenge, LIMIT, tonFor } from '../lib/one-ton.mjs';
import { remark, say, tonGame } from '../lib/ja-ton.mjs';
import { animalPicker } from './animal-picker.js';
import { inPhrases } from './ja-phrases.js';
import { lungeAt } from './load-effects.js';
import { measure } from './analytics.js';
import { escapeHtml, loadAnimalIndex, loadMoreAnimals } from './site.js';
import { sfx, shake } from './sfx.js';

COUNTED.add('ja_ton_start').add('ja_ton_finish');
const root = document.querySelector('[data-ja-ton]');
const $ = selector => root.querySelector(selector);
const input = $('[data-input]'), share = $('[data-share]');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const store = 'abs:ja-ton';
const today = Math.max(0, calendarDay(Date.now()));
const link = challenge(location.hash, latestDay(Date.now()));
let key = link?.key ?? today;
let game, picker, run, skip, posting;
let best = 0;
function read() {
    try { return JSON.parse(localStorage.getItem(store)) || {}; } catch { return {}; }
}

function keep() {
    const book = read();
    if (Number.isInteger(book.best) && book.best <= LIMIT) best = Math.max(best, book.best);
    if (run.over) best = Math.max(best, run.n);
    // A friend's challenge never overwrites the receiver's own daily run.
    if (!link && key === today && !(book.day > today)) {
        book.day = today;
        book.picks = run.picks;
    }
    try { localStorage.setItem(store, JSON.stringify({ ...book, best })); } catch { /* still playable */ }
}

function showWeight(left) {
    $('[data-left]').textContent = left.toLocaleString('ja-JP');
    $('.hp i').style.transform = 'scaleX(' + left / tonFor('kg') + ')';
}
function face(which, slug) {
    const a = game.animals.get(slug);
    const box = $('[data-' + which + ']');
    const img = box.querySelector('img');
    img.src = a.m;
    img.alt = a.n;
    img.style.transform = Boolean(a.f ? a.f === 'left' : a.lf) === (which === 'mine') ? 'scaleX(-1)' : '';
    box.hidden = false;
}

function draw(fresh = false) {
    picker.toTop();
    root.dataset.phase = run.over ? 'end' : 'ask';
    $('[data-play]').hidden = Boolean(run.over);
    $('[data-end]').hidden = !run.over;
    $('[data-verdict]').hidden = $('[data-mine]').hidden = true;
    $('[data-spent]').textContent = '';
    showWeight(run.left);
    if (run.over) return finish();
    $('[data-stage]').textContent = say('Opponent {n}', { n: run.n + 1 });
    const lives = $('[data-lives]');
    lives.setAttribute('aria-label', say('{n} shields left', { n: run.lives }));
    [...lives.children].forEach((img, i) => img.classList.toggle('gone', i >= run.lives));
    face('foe', run.foe);
    $('[data-name]').classList.toggle('long', game.name(run.foe).length > 15);
    $('[data-name]').textContent = game.describe(run.foe);
    const next = run.line[run.n + 1];
    if (next) new Image().src = game.animals.get(next).m;
    $('[data-used]').replaceChildren(...[...run.picks].reverse().map(s => {
        const item = document.createElement('li');
        const img = new Image();
        img.src = game.animals.get(s).i;
        img.alt = game.name(s);
        item.append(img, game.heft(s));
        return item;
    }));
    $('[data-used]').scrollLeft = 0;
    $('[data-pick]').inert = false;
    picker.open(say('Animal name'), { focus: fresh && !picker.touch() });
}

// Save the accepted pick before the first frame, even if the tab closes on impact.
function send(slug) {
    const before = run.left;
    run = game.send(run, slug);
    keep();
    if (run.picks.length === 1) measure('ja_ton_start', { tongue: 'ja' });
    if (run.over) measure('ja_ton_finish', { tongue: 'ja' });
    picker.toTop();
    root.dataset.phase = 'fight';
    $('[data-list]').replaceChildren();
    $('[data-pick]').inert = true;
    face('mine', slug);
    const last = run.fights.at(-1);
    const stage = $('.jt-arena');
    const mine = $('[data-mine]'), foe = $('[data-foe]');
    const stamp = $('[data-verdict]');
    const spent = $('[data-spent]');
    const start = performance.now();
    let frame, lunged = false, hit = false;
    skip = () => {
        skip = null;
        cancelAnimationFrame(frame);
        for (const node of [mine, foe, stage, stamp, spent]) for (const animation of node.getAnimations()) animation.cancel();
        draw(true);
    };
    if (!still.matches) mine.animate([{ transform: 'translateX(-110%)' }, { transform: 'none' }], { duration: 210, easing: 'ease-out' });
    function tick(now) {
        const t = now - start;
        if (!lunged && !still.matches && t >= 210) {
            lunged = true;
            for (const side of [mine, foe]) lungeAt(side, side === mine ? 1 : -1, 0, side.offsetWidth);
        }
        if (!hit && (still.matches || t >= 535)) {
            hit = true;
            sfx.hit();
            shake(stage);
            stamp.hidden = false;
            stamp.querySelector('strong').textContent = say({ win: 'Win', loss: 'Loss', draw: 'Both out' }[last.end]);
            stamp.querySelector('small').textContent = remark(last, game);
            spent.textContent = '−' + game.price(slug);
            if (!still.matches) {
                stamp.animate([{ scale: '1.6', opacity: 0 }, { scale: '1', opacity: 1 }], { duration: 160 });
                spent.animate([{ transform: 'none' }, { transform: 'translate(40px, 60px)', opacity: 0 }], { duration: 620, fill: 'forwards' });
                for (const side of [mine, foe]) if (last.end !== (side === mine ? 'win' : 'loss')) {
                    side.animate([{ filter: 'grayscale(1)' }, { filter: 'grayscale(1)', translate: (side === mine ? '-30%' : '30%') + ' 55%', rotate: side === mine ? '-20deg' : '20deg', opacity: .2 }], { duration: 530, fill: 'forwards' });
                }
            }
        }
        if (hit) showWeight(still.matches ? run.left : Math.round(before + (run.left - before) * Math.min(1, (t - 535) / 445)));
        if (t >= (still.matches ? 530 : 1320)) return skip();
        frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
}
function fast(event) {
    if (!skip || event.isComposing || event.repeat) return;
    event.preventDefault();
    event.stopPropagation();
    skip();
}
root.addEventListener('click', fast, true);
// Keep the keyboard layout in place until the send button's click.
$('[type="submit"]').addEventListener('mousedown', event => event.preventDefault());
window.addEventListener('hashchange', () => {
    if (challenge(location.hash, latestDay(Date.now())) || (link && !location.hash)) location.reload();
});
document.addEventListener('keydown', fast, true);

// Give Safari explicit break points around long animal names and their prices.
function phrases(node, text) {
    inPhrases(node, text.replace(/ \([0-9,]+ kg(?:未満)?\)|[、。]/gu, part => (part.startsWith(' ') ? '|' : '') + part + '|').split('|').filter(Boolean));
}
let ended = 0;
const roundHash = () => '#beat-' + run.n + '-' + key;
function finish() {
    const { buy, post, tip } = game.result(run);
    const last = run.foe || run.fights.at(-1).foe;
    $('[data-total]').textContent = run.n;
    $('.jt-last img').src = game.animals.get(last).m;
    $('.jt-last b').textContent = game.name(last);
    phrases($('[data-tip]'), tip);
    $('[data-buy]').hidden = !buy;
    if (buy) phrases($('[data-buy] span'), buy);
    $('[data-best]').textContent = say('Best on this device, {n} wins', { n: best });
    $('[data-end] [role="status"]').textContent = '';
    $('textarea').hidden = true;
    const finished = run;
    posting.then(module => {
        if (module && run === finished) module.offerTonPost(share, post, say('Post'), roundHash());
    }).catch(() => { /* sharing still works */ });
    ended = performance.now();
    $('[data-again]').focus({ preventScroll: true });
}

$('[data-again]').onclick = () => {
    // The result comes by itself. A tap that was meant to skip the last fight would start the next round and take the score away.
    if (performance.now() - ended < 400) return;
    history.replaceState(null, '', location.pathname);
    $('[data-goal]').hidden = true;
    share.parentNode.querySelector('.xd-x')?.remove();
    const previous = key;
    do { key = newCode(); } while (key === previous);
    run = game.start(key);
    draw(true);
};
share.onclick = async () => {
    const url = location.origin + location.pathname + roundHash();
    measure('share', { tongue: 'ja', content_type: 'ja_ton' });
    try { await navigator.share({ text: say('Beat {n} wins', run), url }); return; }
    catch (error) { if (error?.name === 'AbortError') return; }
    try {
        await navigator.clipboard.writeText(url);
        $('[data-end] [role="status"]').textContent = say('Link copied');
    } catch {
        $('textarea').hidden = false;
        $('textarea').value = url;
        $('textarea').select();
    }
};

async function start() {
    // The search comes with the animals, after the first screen: together they'd be more than a page may load at once.
    const [base, more, { makeTongue }] = await Promise.all([loadAnimalIndex(), loadMoreAnimals('ja'), import('../lib/tongue-finder.mjs')]);
    posting = import('./post-on-x.js').catch(() => null); // the button at the end, ready long before somebody gets there
    const book = JSON.parse(root.dataset.book);
    if (!base.length || !more.length) throw Error('Missing roster');
    game = tonGame(base, more, book);
    picker = animalPicker(root, {
        blocked: s => game.reason(run, s), pick: send, hint: () => say('One ton in total. Each animal once.'),
        look: a => { if (a) new Image().src = a.m; },
        include: () => true
    }, {
        error: () => sfx.error(), shake: !still.matches, notHere: async () => say('No match'),
        label: (a, why) => '<img alt="" src="' + escapeHtml(a.i) + '"><span>' + escapeHtml(a.n) +
            '<small>' + game.heft(a.s) + (why ? ' · ' + why : '') + '</small></span>'
    });
    picker.load(game.roster, makeTongue(game.roster, book, 'ja').lookUp);
    const saved = read();
    if (Number.isInteger(saved.best) && saved.best >= 0 && saved.best <= LIMIT) best = saved.best;
    if (link) {
        $('[data-goal]').hidden = false;
        $('[data-goal]').textContent = say('Beat {n} wins', { n: link.goal });
    }
    try { run = game.replay(key, !link && saved.day === today ? saved.picks : []); }
    catch { run = game.start(key); }
    input.disabled = $('[type="submit"]').disabled = false;
    draw();
}
start().catch(() => {
    $('[data-retry]').hidden = false;
    $('[data-retry]').onclick = () => location.reload();
});
