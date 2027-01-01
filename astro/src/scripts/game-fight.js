import { closePairs, fight, fullHealth, MOST, otherPairs, packFight, packLink, packName, packNeeded, packWords, resultWords, shown, startHealth } from '../lib/game-fight.mjs';
import { guideStats } from '../lib/field-guide.mjs';
import { COUNTED } from '../lib/counted.mjs';
import { measure, visitStep } from './analytics.js';
import { shareGame } from './share-game.js';
import { sfx } from './sfx.js';
import { blow } from './blow.js';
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
const heading = $('#gf-title');
const singleTitle = heading.textContent;
const button = $('[data-fight]');
const outcome = $('[data-outcome]');
const next = $('[data-next]');
const packButton = $('[data-pack]');
let pairs;
let choices;
let asked = JSON.parse(root.dataset.then || '[]'); // the fights players ask for come first
const sizes = $('.gf-photo img').sizes;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const eventName = 'fight_' + root.dataset.gameFight;
COUNTED.add(eventName);
COUNTED.add(eventName + '_send');
COUNTED.add(eventName + '_pack');
for (const code of root.dataset.codes.split(' ')) COUNTED.add('came_' + code + '_fight');
let many = [1, 1]; // how many of each stand there
let offer; // the same two after “Send 5 Wolves”
let held; // after “Next fight” both buttons stay under the thumb
let frame;
let share;

function bar(index, left, words = shown(left), standing = many[index]) {
    const health = cards[index].querySelector('.gf-health');
    const each = fullHealth(animals.get(picks[index].value));
    health.querySelector('i').style.transform = `scaleX(${left / (many[index] * each)})`;
    cards[index].querySelector('.gf-art').dataset.many = many[index] > 1 && left ? '×' + standing : '';
    health.querySelector('span').textContent = words;
}

// The pack comes straight after the 1v1. The room of its words stays, so that nothing on the page moves while it fights.
function reset(counts = [1, 1], pack = false) {
    cancelAnimationFrame(frame);
    frame = 0;
    held = false;
    many = counts;
    heading.textContent = many.some(n => n > 1) ? `${many.join(' vs ')} in ${root.dataset.short}` : singleTitle;
    root.style.paddingTop = '';
    button.disabled = false;
    button.hidden = pack;
    outcome.hidden = !pack;
    outcome.style.visibility = pack ? 'hidden' : '';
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
        if (card.dataset.photo !== animal.slug) {
            card.dataset.photo = animal.slug;
            const photo = card.querySelector('.gf-photo');
            const img = animal.image?.cloneNode();
            if (img) {
                img.sizes = sizes;
                img.loading = 'eager';
                photo.replaceChildren(img);
            } else photo.innerHTML = '<p>No photo yet</p>';
            photo.classList.toggle('flip', !!img && animal.left !== Boolean(i));
        }
        const n = many[i], full = n * fullHealth(animal);
        const start = n > 1 ? shown(full) : startHealth(animal);
        card.querySelector('b span').textContent = packName(animal, n);
        if (letters) card.querySelector('.fg-stats').innerHTML = guideStats(animal, letters, start, n);
        bar(i, full, start);
    });
}

function start() {
    if (button.disabled) return;
    button.disabled = true;
    const fighters = picks.map(pick => animals.get(pick.value));
    const [a, b] = fighters;
    const pack = many.findIndex(n => n > 1); // which side it’s on, -1 in a 1v1
    measure(eventName + (pack < 0 ? '' : '_pack'));
    visitStep('fight');
    let result, words, hash;
    if (pack < 0) {
        result = fight(a, b);
        words = resultWords(result, root.dataset.short, root.dataset.close);
        hash = '#' + a.slug + '/' + b.slug;
    } else {
        const [one, other] = pack ? [a, b] : [b, a];
        result = packFight(one, other, many[pack]);
        words = packWords(result, many[pack], root.dataset.short);
        hash = packLink(one, other, many[pack]);
        if (!pack) result.sides.reverse();
    }
    function finish() {
        frame = 0;
        const { top } = button.getBoundingClientRect();
        result.sides.forEach((side, i) => {
            bar(i, side.left, undefined, result.standing);
            cards[i].classList.toggle('lost', !side.left);
        });
        $('h3').textContent = words.title;
        $('[data-outcome] p').textContent = words.detail;
        $('[data-compare]').href = `/compare?a=${a.slug}&b=${b.slug}` + (pack < 0 ? '' : `&n${'ab'[pack]}=${many[pack]}`);
        $('[data-compare]').hidden = Boolean(a.guest || b.guest);
        if (!profile) history.replaceState(history.state, '', hash); // the address itself can be sent, too
        share = () => shareGame(words.share, location.origin + (profile?.dataset.list || location.pathname) + hash, 'game_fight', $('[data-copied]'));
        root.style.paddingTop = '';
        button.hidden = true;
        outcome.hidden = false;
        pairs ??= closePairs([...animals.values()]);
        choices = otherPairs(pairs, a.slug, b.slug);
        asked = otherPairs(asked, a.slug, b.slug);
        next.hidden = !choices.length;
        // Who needs more of its kind: the loser of a 1v1, or a pack that was too small.
        const loser = (pack >= 0 ? [pack] : result.winner ? [0, 1] : []).find(i => !result.sides[i].left);
        const n = loser == null ? 0 : packNeeded(fighters[1 - loser], fighters[loser]);
        offer = loser ? [1, n] : [n, 1];
        packButton.hidden = !n;
        if (n) packButton.firstElementChild.textContent = 'Send ' + packName(fighters[loser], n);
        outcome.style.visibility = '';
        if (held) hold(next, top);
    }
    if (reduced.matches) return finish();
    const began = performance.now();
    const hits = [0, 0];
    function tick(now) {
        const elapsed = now - began;
        if (reduced.matches) return finish();
        result.sides.forEach((side, i) => {
            // A whole pack strikes in the same moment: one blow and one sound.
            let last;
            const before = side.hits[hits[i] - 1]?.left ?? many[1 - i] * fullHealth(fighters[1 - i]);
            for (let hit; (hit = side.hits[hits[i]]) && elapsed >= 100 + (result.time ? hit.at / result.time : 0) * 1300; hits[i]++) last = hit;
            if (!last) return;
            const art = cards[i].querySelector('.gf-art');
            art.animate([{ transform: 'none' }, { transform: `translateX(${i ? -14 : 14}%) scale(1.07)`, offset: .3 },
                { transform: 'none' }], { duration: 180, easing: 'ease-out' });
            bar(1 - i, last.left, undefined, last.standing);
            blow(cards[1 - i], before - last.left);
            sfx.hit();
        });
        if (elapsed >= 1600) finish();
        else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
}

// Put this button where the other one was tapped. The board scrolls on desktop and the page scrolls on phones.
// At the very top, room above the pair makes up the rest.
function hold(target, top) {
    const board = root.closest('.board-scroll, .screen');
    const scroller = board.scrollHeight > board.clientHeight + 1 ? board : document.scrollingElement;
    scroller.scrollTop += target.getBoundingClientRect().top - top;
    root.style.paddingTop = Math.max(0, top - target.getBoundingClientRect().top) + 'px';
}

button.addEventListener('click', start);
packButton.addEventListener('click', () => {
    reset(offer, true);
    cards[0].scrollIntoView({ block: 'nearest' });
    start();
});
next.addEventListener('click', () => {
    const pair = asked[0] || choices[Math.floor(Math.random() * choices.length)];
    const top = next.getBoundingClientRect().top;
    picks.forEach((pick, i) => { pick.value = pair[i]; });
    reset();
    held = true;
    hold(button, top);
    button.focus({ preventScroll: true });
});
if (import.meta.env.PUBLIC_ABS_DISCORD === 'on') {
    const discord = $('[data-discord]');
    if (discord) {
        COUNTED.add(eventName + '_discord');
        discord.addEventListener('click', () => measure(eventName + '_discord'));
    }
}
$('[data-send]').addEventListener('click', () => {
    measure(eventName + '_send');
    share();
});
for (const pick of picks) pick.addEventListener('change', () => reset());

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
    // #gray-wolf/african-elephant, or five of them: #5-gray-wolf/african-elephant
    const [, n, ...pair] = /^(?:([1-9]\d?)-)?([a-z-]+)\/([a-z-]+)$/.exec(key) || [];
    if (pair.length && pair.every(slug => animals.has(slug)) && (!n || n > 1 && n <= MOST)) {
        root.dispatchEvent(new Event('duel'));
        picks.forEach((pick, i) => { pick.value = pair[i]; });
        reset([Number(n || 1), 1]);
        root.scrollIntoView({ block: 'center' });
    } else if (animals.has(key)) {
        const detail = document.getElementById(key);
        detail.open = true;
        detail.scrollIntoView();
    } else if (key === 'real-animals') {
        real.click();
        real.scrollIntoView({ block: 'center' });
    } else if (key === 'codes') document.getElementById(key)?.scrollIntoView();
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
            if (frame) reset();
            root.hidden = true;
            box.hidden = false;
            close = startDay({ box, letters, code, title: root.dataset.short, day, plan, animals: new Map([...animals].filter(([, { guest }]) => !guest)), read, write, back, count, refresh, joined,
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
