import { closePairs, fight, fullHealth, otherPairs, resultWords, shown, startHealth } from '../lib/game-fight.mjs';
import { guideStats } from '../lib/field-guide.mjs';
import { COUNTED } from '../lib/counted.mjs';
import { measure, visitStep } from './analytics.js';
import { shareGame } from './share-game.js';
import { sfx } from './sfx.js';
import { dayNumber, dayStart, untilNext } from '../lib/extreme-diff-day.mjs';
import { dayAt } from '../lib/game-plan.mjs';

const root = document.querySelector('[data-game-fight]');
const letters = root.dataset.letters && JSON.parse(root.dataset.letters);
const $ = selector => root.querySelector(selector);
const table = document.querySelector('.gn [data-stats]');
const profile = root.closest('[data-game-animal]');
const gallery = $('[data-gallery]');
const rows = profile ? gallery.querySelectorAll('[data-animal]') : table.tBodies[0].rows;
const animals = new Map([...rows].map(row => {
    const animal = JSON.parse(row.dataset.animal);
    return [animal.slug, { ...animal, image: row.querySelector('img') }];
}));
const cards = [...root.querySelectorAll('.gf-card')];
const picks = cards.map(card => card.querySelector('select'));
const button = $('[data-fight]');
const outcome = $('[data-outcome]');
const next = $('[data-next]');
let pairs;
let choices;
let asked = JSON.parse(root.dataset.then || '[]'); // the fights players ask for come first
const sizes = $('.gf-photo img').sizes;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const eventName = 'fight_' + root.dataset.gameFight;
COUNTED.add(eventName);
COUNTED.add(eventName + '_send');
for (const code of root.dataset.codes.split(' ')) COUNTED.add('came_' + code + '_fight');
let frame;
let share;

function bar(index, left, ready = false) {
    const health = cards[index].querySelector('.gf-health');
    const animal = animals.get(picks[index].value);
    health.querySelector('i').style.transform = `scaleX(${left / fullHealth(animal)})`;
    health.querySelector('span').textContent = ready ? startHealth(animal) : shown(left);
}

function reset() {
    cancelAnimationFrame(frame);
    root.style.paddingTop = '';
    button.disabled = button.hidden = false;
    outcome.hidden = true;
    if (gallery) gallery.hidden = Boolean(picks[0].value);
    $('[data-copied]').textContent = '';
    cards.forEach((card, i) => {
        const animal = animals.get(picks[i].value);
        card.querySelector('.gf-art').getAnimations().forEach(animation => animation.cancel());
        card.classList.remove('lost');
        card.classList.toggle('empty', !animal);
        if (!animal) {
            card.querySelector('b span').textContent = 'Pick yours';
            button.hidden = true;
            return;
        }
        const photo = card.querySelector('.gf-photo');
        const img = animal.image?.cloneNode();
        if (img) {
            img.sizes = sizes;
            img.loading = 'eager';
            photo.replaceChildren(img);
        } else photo.innerHTML = '<p style="margin:0;line-height:clamp(100px,31vw,170px);color:var(--text-2)">No photo yet</p>';
        photo.classList.toggle('flip', !!img && animal.left !== Boolean(i));
        card.querySelector('b span').textContent = animal.name;
        if (letters) card.querySelector('.fg-stats').innerHTML = guideStats(animal, letters, startHealth(animal));
        else bar(i, fullHealth(animal), true);
    });
}

function start() {
    if (button.disabled) return;
    button.disabled = true;
    measure(eventName);
    visitStep('fight');
    const [a, b] = picks.map(pick => animals.get(pick.value));
    const result = fight(a, b);
    const words = resultWords(result, root.dataset.short, root.dataset.close);
    const hash = '#' + a.slug + '/' + b.slug;
    function finish() {
        result.sides.forEach((side, i) => {
            bar(i, side.left);
            cards[i].classList.toggle('lost', !side.left);
        });
        $('h3').textContent = words.title;
        $('[data-outcome] p').textContent = words.detail;
        $('[data-compare]').href = `/compare?a=${a.slug}&b=${b.slug}`;
        $('[data-compare]').hidden = !a.image || !b.image;
        if (!profile) history.replaceState(history.state, '', hash); // the address itself can be sent, too
        share = () => shareGame(words.share, location.origin + (profile?.dataset.list || location.pathname) + hash, 'game_fight', $('[data-copied]'));
        root.style.paddingTop = '';
        button.hidden = true;
        outcome.hidden = false;
        pairs ??= closePairs([...animals.values()]);
        choices = otherPairs(pairs, a.slug, b.slug);
        asked = otherPairs(asked, a.slug, b.slug);
        next.hidden = !choices.length;
    }
    if (reduced.matches) return finish();
    const began = performance.now();
    const hits = [0, 0];
    function tick(now) {
        const elapsed = now - began;
        if (reduced.matches) return finish();
        result.sides.forEach((side, i) => {
            for (let hit; (hit = side.hits[hits[i]]) && elapsed >= 100 + (result.time ? hit.at / result.time : 0) * 1300; hits[i]++) {
                const art = cards[i].querySelector('.gf-art');
                art.animate([{ transform: 'none' }, { transform: `translateX(${i ? -14 : 14}%) scale(1.07)`, offset: .3 },
                    { transform: 'none' }], { duration: 180, easing: 'ease-out' });
                bar(1 - i, hit.left);
                sfx.hit();
            }
        });
        if (elapsed >= 1600) finish();
        else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
}

button.addEventListener('click', start);
next.addEventListener('click', () => {
    const pair = asked[0] || choices[Math.floor(Math.random() * choices.length)];
    const top = next.getBoundingClientRect().top;
    picks.forEach((pick, i) => { pick.value = pair[i]; });
    reset();
    // The board scrolls on desktop and the page scrolls on phones. At the very
    // top, make up the remaining distance above the pair until the result lands.
    const board = root.closest('.board-scroll, .screen');
    const scroller = board.scrollHeight > board.clientHeight + 1 ? board : document.scrollingElement;
    scroller.scrollTop += button.getBoundingClientRect().top - top;
    root.style.paddingTop = Math.max(0, top - button.getBoundingClientRect().top) + 'px';
    button.focus({ preventScroll: true });
});
$('[data-send]').addEventListener('click', () => {
    measure(eventName + '_send');
    share();
});
for (const pick of picks) pick.addEventListener('change', reset);

export function openAnimal(pick, daily) {
    root.hidden = daily;
    picks[0].value = pick;
    picks[1].value = profile.dataset.slug;
    reset();
    if (daily) return $('[data-day-start]').click();
    root.scrollIntoView({ block: 'start' });
    if (pick) start();
    else gallery.querySelector('button').focus({ preventScroll: true });
}
gallery?.addEventListener('click', event => {
    const item = event.target.closest('[data-pick]');
    if (item) openAnimal(item.dataset.pick, false);
});

// Keep the two rating views together. game-rate.js still owns the vote counts and switches between them.
const gameBoard = document.querySelector('[data-game-board]');
const others = document.querySelector('[data-other-boards]');
// The shared ratings script clones the real board on each refresh. Keep its
// vote links, but copy the game tile's spelling and font sizing on this page.
if (others) new MutationObserver(() => {
    for (const tile of others.querySelectorAll('[data-player-board] .tchip')) {
        const slug = tile.getAttribute('href').split('/').pop();
        const label = gameBoard.querySelector(`a[href="#${slug}"] .tl-name`);
        if (label) tile.querySelector('.tl-name').replaceWith(label.cloneNode(true));
    }
}).observe(others, { childList: true });
const inGame = document.querySelector('[data-in-game]');
const real = document.querySelector('[data-real]');
const progress = document.querySelector('[data-game-rate] [data-progress]');
function explainBoard() {
    if (!progress.firstChild) return;
    const count = progress.textContent.split('.')[0];
    const basis = gameBoard.hidden ? 'how strong the real animals are' : 'the game’s own numbers';
    progress.firstChild.data = count + '. Until then the list below goes by ' + basis + '.';
}
if (progress) new MutationObserver(explainBoard).observe(progress, { childList: true });
document.querySelector('.gr-tabs')?.addEventListener('click', event => {
    if (!event.target.closest('button')) return;
    const game = event.target === inGame;
    if (game) {
        real.click();
        real.setAttribute('aria-pressed', 'false');
    }
    gameBoard.hidden = !game;
    others.hidden = game;
    inGame.setAttribute('aria-pressed', String(game));
    const ranking = document.querySelector('.fg-ranking');
    if (ranking) ranking.hidden = !game;
    explainBoard();
});

function follow() {
    const key = location.hash.slice(1);
    const pair = key.split('/');
    if (pair.length === 2 && pair.every(slug => animals.has(slug))) {
        root.dispatchEvent(new Event('duel'));
        picks.forEach((pick, i) => { pick.value = pair[i]; });
        reset();
        root.scrollIntoView({ block: 'center' });
    } else if (animals.has(key)) {
        const detail = document.getElementById(key);
        detail.open = true;
        detail.scrollIntoView();
    } else if (key === 'real-animals') {
        real.click();
        real.scrollIntoView({ block: 'center' });
    }
}
if (!profile) window.addEventListener('hashchange', follow);
document.addEventListener('click', event => {
    const link = event.target.closest('[data-numbers] a');
    if (link?.hash && link.hash === location.hash) {
        event.preventDefault();
        follow();
    }
});
if (!profile) document.addEventListener('DOMContentLoaded', follow);

const daily = $('[data-day-start]');
if (daily) {
    const code = root.dataset.gameFight;
    const plan = JSON.parse(daily.dataset.plan);
    const box = document.querySelector('[data-game-day]');
    const lower = document.querySelector('.tl-round [data-day-start]');
    const records = new Map();
    const today = () => dayNumber(Date.now());
    const count = step => measure('day_' + code + '_' + step);
    for (const step of ['start', 'finish', 'send', 'join']) COUNTED.add('day_' + code + '_' + step);
    const key = day => 'abs-' + code + '-' + day;
    function read(day) {
        const receipt = window.ABS_USER?.economy?.[code]?.game;
        if (receipt?.day === day) return { picks: receipt.picks, score: receipt.points, saved: true };
        try {
            const save = JSON.parse(localStorage.getItem(key(day)));
            if (Array.isArray(save?.picks)) return save;
        } catch { /* private storage */ }
        return records.get(day);
    }
    function write(day, save) {
        records.set(day, save);
        try { localStorage.setItem(key(day), JSON.stringify(save)); } catch { /* keep it in this tab */ }
    }
    let timer, close, opening;
    function refresh(scroll = false) {
        clearTimeout(timer);
        const day = today();
        const game = read(day);
        const n = game?.picks.length || 0;
        const done = n === 7;
        const challenge = /^#beat-(0|[1-9]\d{0,2})-(\d+)$/.exec(location.hash);
        const friend = challenge && +challenge[1] <= 700 && +challenge[2] === day;
        const first = dayAt(plan, day)?.fights[0];
        daily.hidden = !!profile || !first;
        if (lower) lower.hidden = !first;
        if (first) {
            const text = done ? 'Today: ' + game.score + ' points' : game ? 'Go on: fight ' + (n + 1) + ' of 7'
                : friend ? 'Beat ' + challenge[1] + ': the same 7 fights' : 'Play today’s 7 fights';
            daily.querySelector('b').textContent = text;
            if (lower) lower.textContent = text;
            daily.querySelector('small').textContent = done ? 'New fights in ' + untilNext(Date.now())
                : 'Who barely beats the ' + animals.get(first).name + '?';
            daily.classList.toggle('btn-gold', !done);
            button.classList.toggle('btn-gold', done || !!profile);
            if (scroll && friend && !root.hidden) root.scrollIntoView();
        }
        timer = setTimeout(refresh, Math.min(60000, dayStart(day + 1) - Date.now() + 10));
    }
    function back() {
        close?.();
        close = null;
        box.hidden = true;
        root.hidden = false;
        refresh();
        (profile ? picks[0] : daily).focus({ preventScroll: true });
        root.scrollIntoView();
    }
    async function open(joined) {
        if (opening) return;
        if (close && !box.hidden) { box.scrollIntoView(); return; }
        opening = true;
        const day = today();
        const kept = read(day);
        if (!kept) count('start');
        if (kept?.picks.length !== 7) visitStep('play');
        try {
            const { startDay } = await import('./game-day.js');
            if (button.disabled && !button.hidden) reset();
            root.hidden = true;
            box.hidden = false;
            close = startDay({ box, letters, code, title: root.dataset.short, day, plan, animals: new Map([...animals].filter(([, { image }]) => image)), read, write, back, count, refresh, joined,
                newDay: () => { back(); open(false); } });
        } catch (error) {
            back();
            if (profile) profile.dispatchEvent(new Event('day-error'));
            else daily.querySelector('small').textContent = 'Couldn’t load the fights. Tap to retry.';
            console.error(error);
        } finally { opening = false; }
    }
    root.addEventListener('duel', () => { if (root.hidden) back(); });
    for (const entry of [daily, lower]) entry?.addEventListener('click', () => open(false));
    for (const name of ['hashchange', 'pageshow']) window.addEventListener(name, () => refresh(true));
    for (const name of ['abs:user', 'abs:reward', 'visibilitychange']) document.addEventListener(name, () => refresh());
    window.addEventListener('storage', () => refresh());
    refresh(true);
    // Back with an account made on the score screen: straight to that score, now with its points.
    try {
        const joined = sessionStorage.getItem('abs-day-joined') === code;
        sessionStorage.removeItem('abs-day-joined');
        if (joined && read(today())?.picks.length === 7) open(true);
    } catch { /* private storage */ }
}

const heads = table ? [...table.tHead.rows[0].cells] : [];
heads.forEach((head, index) => head.querySelector('button').addEventListener('click', () => {
    const current = head.getAttribute('aria-sort');
    const words = index === 0 || head.textContent.trim() === 'Class';
    const asc = current ? current === 'descending' : words;
    for (const cell of heads) cell.removeAttribute('aria-sort');
    head.setAttribute('aria-sort', asc ? 'ascending' : 'descending');
    const body = table.tBodies[0];
    const rows = [...body.rows].sort((a, b) => {
        const x = a.cells[index].textContent;
        const y = b.cells[index].textContent;
        const none = ['N/A', '–'];
        if (none.includes(x) || none.includes(y)) return Number(none.includes(x)) - Number(none.includes(y));
        return (asc ? 1 : -1) * (words ? x.localeCompare(y, 'en') : parseFloat(x.replaceAll(',', '')) - parseFloat(y.replaceAll(',', '')));
    });
    body.append(...rows);
}));
