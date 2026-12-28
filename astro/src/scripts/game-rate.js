import { nextAnimal, playerList, progress, rating, MIN_PLAYERS, TIERS } from '../lib/game-rate.mjs';
import { live, visitStep } from './analytics.js';
import { sfx } from './sfx.js';

const root = document.querySelector('[data-game-rate]');
const $ = selector => root.querySelector(selector);
const code = root.dataset.gameRate;
const names = new Map(JSON.parse(root.dataset.roster));
const slugs = [...names.keys()];
const buttons = [...root.querySelectorAll('[data-tier]')];
const board = document.querySelector('.board-scroll .tier-board');
const tiles = new Map(slugs.map(slug => [slug, board.querySelector(`a[href="/stats/${slug}"]`).parentElement]));
const key = 'abs-rated-' + code;
const rated = new Set();
const skipped = new Set();
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let totals;
let current;
let busy = false;
let players;

function restore() {
    try {
        for (const slug of JSON.parse(localStorage.getItem(key) || '[]')) rated.add(slug);
    } catch { /* This page still remembers. */ }
}

function showNext() {
    busy = false;
    restore();
    current = nextAnimal(slugs, totals?.animals || {}, rated, skipped);
    if (!current) {
        const focused = $('.gr-turn').contains(document.activeElement);
        $('.gr-turn').hidden = true;
        $('.gr-done').hidden = false;
        if (focused) $('.gr-done a').focus({ preventScroll: true });
        return;
    }
    const photo = tiles.get(current).querySelector('img').cloneNode();
    photo.removeAttribute('class');
    photo.sizes = '68px';
    $('.gr-photo').replaceChildren(photo);
    $('[data-name]').textContent = names.get(current);
    for (const button of buttons) button.setAttribute('aria-label', `${button.dataset.tier} tier for ${names.get(current)}`);
}

function showBoard(byPlayers) {
    $('[data-real]').setAttribute('aria-pressed', String(!byPlayers));
    $('[data-players]').setAttribute('aria-pressed', String(byPlayers));
    $('[data-credit]').hidden = !byPlayers;
    board.hidden = byPlayers;
    players?.remove();
    if (!byPlayers) return;
    const { ranked, waiting } = playerList(slugs, totals);
    $('[data-credit]').textContent = `Rated by ${totals.people} players on this page. Not the game’s own numbers.`;
    // Copy one row's markup and scoped styles, including for tiers absent from the real list.
    players = board.cloneNode(false);
    players.hidden = false;
    players.dataset.playerBoard = '';
    const sample = board.querySelector('.tier-row');
    for (const button of buttons) {
        const { tier, label } = button.dataset;
        const group = ranked.filter(item => item.tier === tier);
        if (!group.length) continue;
        const row = sample.cloneNode(false);
        const style = 'tier-' + tier.toLowerCase();
        row.removeAttribute('id');
        row.className = 'tier-row ' + style;
        row.setAttribute('aria-label', `${tier} tier: ${label}`);
        const header = sample.querySelector('header').cloneNode(true);
        header.querySelector('i').className = 'tier-badge lg ' + style;
        header.querySelector('i').textContent = tier;
        header.querySelector('span').textContent = label;
        header.querySelector('small').textContent = group.length;
        const list = sample.querySelector('ol').cloneNode(false);
        for (const { slug, votes } of group) {
            const tile = tiles.get(slug).cloneNode(true);
            tile.querySelector('a').title = `${names.get(slug)}: ${votes} votes`;
            tile.querySelector('.tl-score').textContent = `${votes} votes`;
            list.append(tile);
        }
        row.append(header, list);
        players.append(row);
    }
    if (waiting.length) {
        const note = document.createElement('p');
        note.textContent = 'Not enough votes yet: ' + waiting.map(slug => names.get(slug)).join(', ');
        players.append(note);
    }
    board.after(players);
}

function summary() {
    const ready = totals.people >= MIN_PLAYERS;
    $('[data-progress]').textContent = ready ? '' : progress(totals.people);
    $('.gr-views').hidden = !ready;
    if (board.hidden) showBoard(true);
}

function drop(button) {
    const photo = $('.gr-photo');
    const from = photo.getBoundingClientRect();
    const to = button.getBoundingClientRect();
    const dx = to.left + (to.width - from.width) / 2 - from.left;
    const dy = to.top + (to.height - from.height) / 2 - from.top;
    photo.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(.45)`, offset: .75 },
        { transform: `translate(${dx}px, ${dy}px) scale(.12)`, opacity: 0 }], { duration: 320, easing: 'ease-in', fill: 'forwards' });
}

function rate(button) {
    if (busy || !current) return;
    restore();
    if (rated.has(current)) return showNext();
    busy = true;
    const first = !rated.size;
    rated.add(current);
    try { localStorage.setItem(key, JSON.stringify([...rated])); } catch { /* This page only. */ }
    const tier = button.dataset.tier;
    if (live) {
        navigator.sendBeacon?.('/api/tally', `tier_${code}_${current}_${tier.toLowerCase()}`);
        if (first) navigator.sendBeacon?.('/api/tally', `tier_${code}_people`);
        visitStep('rate');
    }
    sfx.hit();
    if (totals) {
        if (first) totals.people++;
        const counts = totals.animals[current] ||= [0, 0, 0, 0, 0, 0];
        counts[TIERS.indexOf(tier)]++;
        const result = rating(counts);
        $('[data-result]').textContent = result.votes === 1 ? 'You’re the first to rate it' : `Players say ${result.tier} so far, ${result.votes} votes`;
        summary();
    }
    if (reduced.matches) return showNext();
    drop(button);
    setTimeout(() => {
        $('.gr-photo').getAnimations().forEach(animation => animation.cancel());
        $('[data-result]').textContent = '';
        showNext();
    }, 900);
}

for (const button of buttons) button.addEventListener('click', event => {
    if (event.detail < 2) rate(button);
});
$('[data-skip]').addEventListener('click', () => {
    if (busy || !current) return;
    skipped.add(current);
    $('[data-result]').textContent = '';
    showNext();
});
$('[data-real]').addEventListener('click', () => showBoard(false));
$('[data-players]').addEventListener('click', () => showBoard(true));

showNext();
const observer = new IntersectionObserver(async entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    try {
        const response = await fetch('/api/tally?tiers=' + code);
        if (!response.ok) return;
        const data = await response.json();
        if (!Number.isInteger(data.people) || !data.animals) return;
        totals = data;
        summary();
        if (!busy && !root.contains(document.activeElement)) showNext();
    } catch { /* Ratings still work without the counter. */ }
}, { rootMargin: '300px' });
observer.observe(root);
