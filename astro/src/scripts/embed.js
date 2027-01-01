import { closePairs, fight, fullHealth, otherPairs, packFight, packName, packNeeded, packWords, resultWords, shown, startHealth } from '../lib/game-fight.mjs';
import { blow } from './blow.js';

const root = document.querySelector('main');
const { code, short, close } = root.dataset;
const ranked = JSON.parse(root.dataset.ranked);
const animals = new Map(ranked.map(a => [a.slug, a]));
const cards = [...root.querySelectorAll('.card')];
const picks = cards.map(card => card.querySelector('select'));
const heading = root.querySelector('h1');
const singleTitle = heading.textContent;
const status = root.querySelector('[role=status]');
const hint = status.firstElementChild;
const play = root.querySelector('[data-fight]');
const next = root.querySelector('[data-next]');
const pack = root.querySelector('[data-pack]');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let asked = JSON.parse(root.dataset.then);
let pairs, choices, offer, frame;
let started = false;

function tally(step) {
    fetch('/api/tally', {
        method: 'POST', body: `embed_${step}_${code}`, credentials: 'omit', referrerPolicy: 'origin', keepalive: true
    }).catch(() => {});
}

const referrer = document.referrer && new URL(document.referrer).host;
for (const link of root.querySelectorAll('a')) {
    const url = new URL(link.href);
    url.searchParams.set('utm_content', referrer || 'unknown');
    link.href = url.href;
    link.addEventListener('click', () => tally('out'));
}

if (window.IntersectionObserver) {
    const observer = new IntersectionObserver(entries => {
        if (document.hidden || !entries.some(entry => entry.intersectionRatio >= .5)) return;
        observer.disconnect();
        document.removeEventListener('visibilitychange', watch);
        tally('seen');
    }, { threshold: .5 });
    function watch() {
        observer.disconnect();
        if (!document.hidden) observer.observe(root);
    }
    document.addEventListener('visibilitychange', watch);
    watch();
}

const fighters = () => picks.map(pick => animals.get(pick.value));

function bar(i, animal, count, left, standing = count, label = shown(left)) {
    const card = cards[i];
    card.querySelector('i').style.transform = `scaleX(${left / (count * fullHealth(animal))})`;
    card.querySelector('.health span').textContent = label;
    card.querySelector('.art').dataset.many = count > 1 && left ? '×' + standing : '';
}

function reset(counts = [1, 1]) {
    cancelAnimationFrame(frame);
    heading.textContent = counts.some(n => n > 1) ? counts.join(' vs ') + ' in ' + short : singleTitle;
    status.replaceChildren(hint);
    play.hidden = play.disabled = false;
    next.hidden = pack.hidden = true;
    fighters().forEach((animal, i) => {
        const card = cards[i];
        const n = counts[i];
        card.classList.remove('lost');
        card.querySelector('.art').getAnimations().forEach(animation => animation.cancel());
        const img = card.querySelector('img');
        if (img.getAttribute('src') !== animal.src) img.src = animal.src;
        img.classList.toggle('flip', animal.left !== Boolean(i));
        card.querySelector('b span').textContent = packName(animal, n);
        const full = n * fullHealth(animal);
        bar(i, animal, n, full, n, n > 1 ? shown(full) : startHealth(animal));
    });
}

function start(counts = [1, 1]) {
    if (play.disabled) return;
    if (!started) tally('fight');
    started = true;
    play.disabled = true;
    const pair = fighters();
    const [a, b] = pair;
    const group = counts.findIndex(n => n > 1);
    const result = group < 0 ? fight(a, b) : packFight(pair[1 - group], pair[group], counts[group]);
    const words = group < 0 ? resultWords(result, short, close) : packWords(result, counts[group], short);
    // packFight always returns the pack second. Keep it on the side the player chose.
    if (group === 0) result.sides.reverse();

    function finish() {
        result.sides.forEach((side, i) => {
            bar(i, pair[i], counts[i], side.left, result.standing);
            cards[i].classList.toggle('lost', !side.left);
        });
        status.textContent = words.title;
        pairs ??= closePairs(ranked);
        choices = otherPairs(pairs, a.slug, b.slug);
        asked = otherPairs(asked, a.slug, b.slug);
        play.hidden = true;
        next.hidden = !choices.length;
        const loser = (group >= 0 ? [group] : result.winner ? [0, 1] : []).find(i => !result.sides[i].left);
        const n = loser == null ? 0 : packNeeded(pair[1 - loser], pair[loser]);
        pack.hidden = !n;
        if (n) {
            offer = loser ? [1, n] : [n, 1];
            pack.textContent = 'Send ' + packName(pair[loser], n);
        }
        if (document.activeElement === document.body || document.activeElement === play) next.focus({ preventScroll: true });
    }

    if (reduced.matches) return finish();
    const began = performance.now();
    const hits = [0, 0];
    function tick(now) {
        const elapsed = now - began;
        if (reduced.matches || elapsed >= 1600) return finish();
        result.sides.forEach((side, i) => {
            let last;
            const before = side.hits[hits[i] - 1]?.left ?? counts[1 - i] * fullHealth(pair[1 - i]);
            for (let hit; (hit = side.hits[hits[i]]) && elapsed >= 100 + (result.time ? hit.at / result.time : 0) * 1300; hits[i]++) last = hit;
            if (!last) return;
            cards[i].querySelector('.art').animate([{ transform: 'none' },
                { transform: `translateX(${i ? -14 : 14}%) scale(1.07)`, offset: .3 }, { transform: 'none' }],
            { duration: 180, easing: 'ease-out' });
            bar(1 - i, pair[1 - i], counts[1 - i], last.left, last.standing);
            blow(cards[1 - i], before - last.left);
        });
        frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
}

play.addEventListener('click', () => start());
pack.addEventListener('click', () => {
    reset(offer);
    start(offer);
});
next.addEventListener('click', () => {
    const pair = asked[0] || choices[Math.floor(Math.random() * choices.length)];
    picks.forEach((pick, i) => { pick.value = pair[i]; });
    reset();
    play.focus({ preventScroll: true });
});
for (const pick of picks) pick.addEventListener('change', () => reset());
