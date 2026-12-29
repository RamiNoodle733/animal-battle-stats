import { calendarDay, syncClock } from '../../../lib/game-day.mjs';
import { burst } from './load-effects.js';
import { PRIZE, badgeAttrs, badgeName } from '../lib/prize.mjs';
// Behaviour shared by every screen: HUD menus, quick search, sound effects,
// 3D card tilt and the signed-in player chip. Plain DOM, no framework.
import { sfx, isSoundOn, setSound } from './sfx.js';
import { overPage } from './over-page.js';
import { searchAnimals, escapeHtml } from '../lib/animal-search.mjs';
export { searchAnimals, escapeHtml };
import './track.js';
import { measure } from './analytics.js';
import { quickStep } from '../lib/counted.mjs';
import { longAway } from '../lib/one-tap.mjs';
import { dayNumber, dropRounds, keptRounds, keepStarts, savedGame, finished, markSaved, onThisDevice, roundsFor, unsaved } from '../lib/extreme-diff-day.mjs';
import { guestLevel } from '../lib/guest-level.mjs';
import { rankedName } from './player-link.js';
import { importGames } from '../lib/device-run.mjs';
import { mayBeLive } from '../lib/live-hours.mjs';

// A dot on the daily game (menu and dock) until today's is played.
const freshFights = (yes) => document.documentElement.classList.toggle('daily-new', yes);
freshFights(!finished(savedGame(dayNumber(Date.now()))));

// Our own stream: asked for only in its hours, on opening a page and on coming back to it.
const live = () => { if (!document.hidden && (mayBeLive(Date.now()) || document.documentElement.classList.contains('is-live-now'))) import('./live-now.js').then(({ look }) => look()).catch(() => {}); };
live();
document.addEventListener('visibilitychange', live);

let indexPromise = null;

export function loadAnimalIndex() {
    if (!indexPromise) {
        // Asked for just like the <link rel="preload"> in the games' pages, so that the one it brought is used.
        const get = () => fetch('/data/animals-lite.json').then((response) => {
            if (!response.ok) throw new Error(`animals-lite ${response.status}`);
            return response.json();
        });
        // A dropped request on a weak phone connection gets one more try a second later, and a
        // failure isn't kept, so the next caller (search, Vote, Versus) asks again.
        indexPromise = get()
            .catch(() => new Promise((resolve) => setTimeout(resolve, 1000)).then(get))
            .catch(() => {
                indexPromise = null;
                return [];
            });
    }
    return indexPromise;
}

// Equal-area sizing variables for an animal image (see .animal-art in abs.css).
export function artVars(animal) {
    const ar = Number(animal?.ar) || 1;
    const k = Number(animal?.k) || 1;
    return `--ar:${ar};--k:${k}`;
}

export function toast(message) {
    let node = document.querySelector('.toast');
    if (!node) {
        node = document.createElement('div');
        node.className = 'toast';
        node.setAttribute('role', 'status');
        document.body.appendChild(node);
    }
    node.textContent = message;
    node.classList.add('show');
    clearTimeout(node.timer);
    node.timer = setTimeout(() => node.classList.remove('show'), 2600);
}

// ---------------------------------------------------------------- sound toggle + ui sounds

// Keep the menu and settings switches in sync.
const soundButtons = [...document.querySelectorAll('[data-sound-toggle]')];
function paintSound() {
    for (const button of soundButtons) {
        button.classList.toggle('muted', !isSoundOn());
        button.setAttribute(button.getAttribute('role') === 'switch' ? 'aria-checked' : 'aria-pressed', String(isSoundOn()));
        button.title = isSoundOn() ? 'Sound on (click to mute)' : 'Sound off (click to unmute)';
        const text = button.querySelector('[data-sound-text]');
        if (text) text.textContent = isSoundOn() ? 'Sound effects: on' : 'Sound effects: off';
    }
}
soundButtons.forEach((button) => button.addEventListener('click', () => { setSound(!isSoundOn()); paintSound(); }));
paintSound();

const HOVER_SOUND = '.btn, .card, .menu a, .dock a, .tabs button, .seg button, .seg a, [data-sfx]';
let lastHover = null;
document.addEventListener('pointerover', (event) => {
    if (event.pointerType !== 'mouse') return;
    const target = event.target.closest(HOVER_SOUND);
    if (target && target !== lastHover) sfx.tick();
    lastHover = target;
});
document.addEventListener('click', (event) => {
    const target = event.target.closest('.btn, .card, .menu a, .dock a, [data-sfx="select"]');
    if (target) sfx.select();
    else if (event.target.closest('.tabs button, .seg button, .seg a')) sfx.tab();
}, true);

// ---------------------------------------------------------------- 3D card tilt

const canHover = matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches;
if (canHover) {
    let active = null;
    document.addEventListener('pointermove', (event) => {
        // Cards on the home ring turn with the ring, not with the pointer.
        const card = event.target.closest('.card:not([data-ring] .card)');
        if (active && active !== card) {
            active.style.removeProperty('--rx');
            active.style.removeProperty('--ry');
        }
        active = card;
        if (!card) return;
        const box = card.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width;
        const y = (event.clientY - box.top) / box.height;
        card.style.setProperty('--ry', `${((x - 0.5) * 18).toFixed(2)}deg`);
        card.style.setProperty('--rx', `${((0.5 - y) * 14).toFixed(2)}deg`);
        card.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
        card.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
    }, { passive: true });
    document.addEventListener('pointerleave', () => {
        active?.style.removeProperty('--rx');
        active?.style.removeProperty('--ry');
    });
}

// ---------------------------------------------------------------- more sheet

const sheet = document.getElementById('more-sheet');
let opener;
function closeMenu(restore = false) {
    sheet.classList.remove('open');
    opener?.setAttribute('aria-expanded', 'false');
    if (restore) opener?.focus();
}
function menuPlayer() {
    const user = window.ABS_USER;
    const row = sheet.querySelector('.sheet-me');
    row.hidden = !user;
    sheet.querySelector('.sheet-guest').hidden = Boolean(user);
    if (!user) return;
    row.querySelector('b').textContent = user.displayName || user.username;
    row.querySelector('small').textContent = 'Level ' + (user.level || 1) + ' · See your profile';
    const portrait = row.querySelector('.portrait');
    portrait.textContent = user.level || 1;
    if (user.profileAnimal) loadAnimalIndex().then(list => {
        const animal = list.find(a => a.n === user.profileAnimal || a.s === user.profileAnimal);
        if (animal) portrait.replaceChildren(Object.assign(new Image(), { src: animal.m, alt: '' }));
    }).catch(() => {});
}
document.querySelectorAll('[data-sheet-toggle]').forEach(button => {
    button.addEventListener('click', () => {
        if (sheet.classList.contains('open')) return closeMenu(true);
        opener = button;
        menuPlayer();
        sheet.classList.add('open');
        sheet.scrollTop = 0;
        button.setAttribute('aria-expanded', 'true');
        sheet.querySelector('button').focus({ preventScroll: true });
        sfx.whoosh();
    });
});
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && sheet?.classList.contains('open')) closeMenu(true);
});
sheet?.addEventListener('click', event => { if (event.target.closest('a')) closeMenu(); });
document.addEventListener('click', (event) => {
    if (sheet?.classList.contains('open') && !event.target.closest('#more-sheet, [data-sheet-toggle]')) closeMenu();
});

// ---------------------------------------------------------------- quick search

const dialog = document.getElementById('search-dialog');
const searchWindow = dialog && overPage(dialog);
const input = dialog?.querySelector('[data-search-input]');
const resultList = dialog?.querySelector('[data-search-results]');
let activeIndex = 0;
let current = [];

// "lion vs tiger", "100 men vs gorilla", "orca or great white": a matchup to jump to.
const VS_PATTERN = /^(.+?)\s+(?:vs\.?|v\.?|versus|against|or)\s+(.+)$/i;
const HUMAN_WORDS = /^(human|humans|man|men|person|people|guy|guys|homo sapiens)$/i;
// Other names ("killer whale") and typing mistakes: lib/animal-names.mjs, fetched when somebody opens the search.
let names = null;
const whoIs = (list, query) => (names && query.trim() ? names.meant(list, query, searchAnimals).slice(0, 12) : searchAnimals(list, query));
function fighterFrom(list, text) {
    const match = String(text).trim().match(/^(\d[\d,]*)\s*[x×]?\s+(.+)$/i);
    const count = match ? Math.min(1000000, Math.max(1, Number(match[1].replace(/,/g, '')) || 1)) : 1;
    const name = (match ? match[2] : text).trim();
    if (HUMAN_WORDS.test(name)) return { slug: 'human', name: count > 1 ? 'Humans' : 'Human', img: '/images/human/human.svg', count };
    const words = name.split(/\s+/);
    // "gorillas" finds "gorilla": try the name, then without a plural s.
    const first = (word) => (names ? names.lookUp(list, word, searchAnimals).found : searchAnimals(list, word, 1))[0];
    const animal = first(name) || first(name.replace(/e?s$/i, '')) || names?.spelledLike(list, name, 1)[0] || (words.length > 1 ? first(words.at(-1)) : null);
    return animal ? { slug: animal.s, name: animal.n, img: animal.i, count } : null;
}
function matchupFor(list, query) {
    const parts = String(query || '').trim().match(VS_PATTERN);
    if (!parts) return null;
    const a = fighterFrom(list, parts[1]);
    const b = fighterFrom(list, parts[2]);
    if (!a || !b || a.slug === b.slug) return null;
    const params = new URLSearchParams({ a: a.slug, b: b.slug });
    if (a.count > 1) params.set('na', String(a.count));
    if (b.count > 1) params.set('nb', String(b.count));
    const label = (fighter) => `${fighter.count > 1 ? `${fighter.count.toLocaleString('en-US')} × ` : ''}${fighter.name}`;
    return { href: `/compare?${params}`, a, b, title: `${label(a)} vs ${label(b)}` };
}

function renderResults(list, query = '', all = list) {
    const matchup = matchupFor(all, query);
    const animals = matchup ? [] : list;
    current = [...(matchup ? [matchup] : []), ...animals];
    activeIndex = 0;
    if (!current.length) {
        resultList.innerHTML = '<li class="search-empty">No animal matches that search. Try "lion vs tiger".</li>';
        return;
    }
    const matchupRow = matchup ? `
        <li><a class="sr-vs" href="${matchup.href}" role="option" aria-selected="true">
            <span class="sr-pair"><img src="${matchup.a.img}" alt="" width="40" height="40"><em>VS</em><img src="${matchup.b.img}" alt="" width="40" height="40"></span>
            <span><span class="sr-name">${escapeHtml(matchup.title)}</span><span class="sr-meta">Who would win? Open the fight</span></span>
        </a></li>` : '';
    resultList.innerHTML = matchupRow + animals.map((animal, index) => `
        <li><a href="/stats/${animal.s}" role="option" aria-selected="${!matchup && index === 0}">
            <img src="${animal.i}" alt="" width="50" height="40" loading="lazy">
            <span><span class="sr-name">${escapeHtml(animal.n)}</span><span class="sr-meta">#${animal.r} · ${escapeHtml(animal.t)} · ${escapeHtml(animal.c)}</span></span>
            <span class="tier-badge tier-${animal.tier.toLowerCase()}">${animal.tier}</span>
        </a></li>`).join('');
}

function moveSelection(step) {
    const links = resultList.querySelectorAll('a');
    if (!links.length) return;
    links[activeIndex]?.setAttribute('aria-selected', 'false');
    activeIndex = (activeIndex + step + links.length) % links.length;
    links[activeIndex].setAttribute('aria-selected', 'true');
    links[activeIndex].scrollIntoView({ block: 'nearest' });
    sfx.tick();
}

async function openSearch() {
    if (!dialog) return;
    searchWindow.show();
    sfx.whoosh();
    input.value = '';
    input.focus();
    // The window is on screen first. The list comes a moment later, unless somebody typed in the meantime.
    const list = await loadAnimalIndex();
    requestAnimationFrame(() => setTimeout(() => { if (!input.value) renderResults(searchAnimals(list, '')); }, 0));
}

if (dialog) {
    document.querySelectorAll('[data-open-search]').forEach((button) => button.addEventListener('click', openSearch));
    const look = async () => {
        const list = await loadAnimalIndex();
        renderResults(whoIs(list, input.value), input.value, list);
    };
    input.addEventListener('input', look);
    input.addEventListener('focus', () => import('../lib/animal-names.mjs').then((module) => { names = module; if (input.value) look(); }).catch(() => {}), { once: true });
    input.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown') { event.preventDefault(); moveSelection(1); }
        if (event.key === 'ArrowUp') { event.preventDefault(); moveSelection(-1); }
        const link = resultList.querySelectorAll('a')[activeIndex];
        if (event.key === 'Enter' && link) { event.preventDefault(); location.href = link.href; }
    });
    document.addEventListener('keydown', (event) => {
        const typing = /input|textarea|select/i.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable;
        if (event.key === '/' && !typing && !searchWindow.open) { event.preventDefault(); openSearch(); }
    });
}

// ---------------------------------------------------------------- player chip + rewards

const COIN = PRIZE.coin.small;
const chip = document.querySelector('[data-player-chip]');
const away = chip && longAway();
const badge = document.querySelector('[data-rewards-badge]');

// Calls /api/auth?action=... as the signed-in player. Resolves { ok, status, body }.
// token: null leaves who it is to the cookie.
const savingScores = new Set();
export const scoresSettled = () => Promise.allSettled([...savingScores]);
export function authApi(action, { method = 'GET', body, token = window.ABS_TOKEN } = {}) {
    if (away && !window.ABS_AUTH && !['me', 'providers', 'name', 'world'].includes(action.split('&')[0])) {
        return scoreVisitor.then(() => authApi(action, { method, body, token: token || window.ABS_TOKEN }));
    }
    const headers = { 'X-Clock': String(new Date().getTimezoneOffset()), Accept: 'application/json' };
    headers['X-Zone'] = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (action === 'me' && document.querySelector('[data-extreme]')) headers['X-Extreme'] = '1';
    if (body) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    // A stalled connection never fails, it just never answers.
    const stop = new AbortController();
    const patience = setTimeout(() => stop.abort(), 20000);
    const request = fetch(`/api/auth?action=${action}`, { method, credentials: 'same-origin', headers, body: body ? JSON.stringify(body) : undefined, signal: stop.signal })
        .then(async (response) => {
            syncClock(response.headers?.get?.('Date'), response.headers?.get?.('X-Game-Day'));
            // An answer that can't be read is no answer. A broken page sent as 200 must not pass for a saved score or a guest.
            const answer = await response.json().catch(() => null);
            return { ok: response.ok && answer !== null, status: response.status, body: answer || {} };
        })
        .catch(() => ({ ok: false, status: 0, body: {} }))
        .finally(() => clearTimeout(patience));
    if (method === 'POST' && ['daily-games', 'extreme', 'bracket', 'beat', 'mystery', 'rare', 'lion', 'ton', 'ton-extra'].includes(action)) {
        savingScores.add(request);
        request.finally(() => savingScores.delete(request));
    }
    return request;
}

function paintBadge(ready) {
    if (!badge) return;
    badge.textContent = ready > 9 ? '9+' : String(ready || 0);
    badge.hidden = !ready;
}

// abs:in: somebody was logged in here last time, for the header's first moment on the next page (Base.astro). abs:been: somebody ever was.
export function keepAsking(yes) {
    try {
        if (yes || localStorage.getItem('abs:in') !== null) localStorage.setItem('abs:been', '1');
        if (yes) {
            localStorage.setItem('abs:in', '1');
            localStorage.setItem('abs:seen', String(Date.now()));
        } else localStorage.removeItem('abs:in');
    } catch { /* storage is blocked */ }
}

// Somebody logged out or in, in another tab: this page may show the wrong player.
let elsewhere = false;

export function paintBell(count) {
    const n = Math.max(0, Number(count) || 0);
    const bell = document.querySelector('[data-bell]');
    if (bell) {
        bell.hidden = !window.ABS_USER;
        const social = document.querySelector('.hud-social');
        if (social) social.hidden = !bell.hidden;
        const badge = bell.querySelector('.rw-badge');
        badge.hidden = !n;
        badge.textContent = n > 9 ? '9+' : String(n);
        bell.setAttribute('aria-label', "What's new" + (n ? ', ' + n + ' unread' : ''));
    }
    document.title = (n ? '(' + n + ') ' : '') + document.title.replace(/^\(\d+\) /, '');
    try {
        const update = n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.();
        update?.catch(() => {});
    } catch { /* App badges may be disabled. */ }
}

function paintChip(user) {
    paintBell(user.unseen);
    if (sheet?.classList.contains('open')) menuPlayer();
    if (!chip) return;
    const level = Number(user.level) || 1;
    const progress = level >= 100 ? 100 : user.xpToNext ? Math.min(100, Math.round(((Number(user.xp) || 0) / user.xpToNext) * 100)) : 0;
    chip.title = `${user.displayName || user.username} · ${badgeName(level, user.prestige)} · ${Number(user.battlePoints || 0).toLocaleString('en-US')} BattlePoints`;
    chip.href = '/profile';
    // On a phone only the level shows, and a number alone says nothing.
    chip.setAttribute('aria-label', `Your profile, ${badgeName(level, user.prestige)}`);
    chip.classList.add('signed-in');
    chip.classList.remove('is-asking', 'has-level');
    try { localStorage.removeItem('abs:level'); } catch { /* storage is blocked */ }
    chip.innerHTML = `<span class="lvl" ${badgeAttrs(level, user.prestige)}>${level}</span>
        <span class="who"><span>${rankedName(user, escapeHtml(user.displayName || user.username))}</span><span class="xpbar"><i style="width:${progress}%"></i></span></span>
        <span class="bp" title="BattlePoints" data-wallet><img src="${COIN}" alt="" width="20" height="20"><span data-wallet-n>${Number(user.battlePoints || 0).toLocaleString('en-US')}</span></span>`;
    paintBadge(user.economy?.ready);
    document.querySelectorAll('[data-staff-link]').forEach((link) => { link.hidden = !['admin', 'moderator'].includes(user.role); });
    document.querySelectorAll('[data-owner-link]').forEach((link) => { link.hidden = user.role !== 'admin'; });
}

// A guest who has played sees the level an account would start with, next to the way in. The page before leaves it in abs:level, so
// it is there from the first moment (Base.astro). Not on a device that had an account: that one has a level of its own.
function paintGuestLevel(now = false, other) {
    if (!chip || window.ABS_USER || window.ABS_UNSURE || !newHere()) return;
    const { level, coins, xp } = guestLevel(Date.now(), other);
    const node = chip.querySelector('.lvl');
    const news = now && level > (Number(node.textContent) || 1);
    chip.classList.toggle('has-level', level > 1);
    delete node.dataset.prestige;
    node.removeAttribute('aria-label');
    node.removeAttribute('title');
    node.textContent = level > 1 ? level : '?';
    const words = level > 1 ? `Sign up to keep level ${level}: ${coins.toLocaleString('en-US')} BattlePoints and ${xp} XP are waiting` : 'Sign up';
    chip.setAttribute('aria-label', words);
    chip.title = level > 1 ? words : '';
    try { if (level > 1) localStorage.setItem('abs:level', level); else localStorage.removeItem('abs:level'); } catch { /* storage is blocked */ }
    if (news && !matchMedia('(prefers-reduced-motion: reduce)').matches) node.animate([{ transform: 'scale(1.9) rotate(-8deg)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.2, 1.4, 0.4, 1)' });
}
document.addEventListener('abs:waiting', ({ detail }) => paintGuestLevel(!document.querySelector('[data-extreme][data-phase="over"]'), detail || undefined));

// "Player 37", one of the first 100 (lib/player-numbers.js), as an ear tag with the number on it.
export const tagHtml = (number) => `<span class="p-tag" role="img" aria-label="Player ${number}"><small>Player</small><b>${number}</b></span>`;

// The daily run on this device, then the account's. Played means any qualifying game today.
const flame = document.querySelector('[data-hud-streak]');
let dailyWords = n => `${n} ${n === 1 ? 'day' : 'days'} in a row`;
function labelDays(streak) {
    if (flame && streak) {
        flame.title = dailyWords(streak);
        flame.setAttribute('aria-label', flame.title);
    }
    for (const node of document.querySelectorAll('[data-day-run]')) {
        node.hidden = !streak;
        node.textContent = streak ? dailyWords(streak) : '';
    }
}
export function translateDays(say) {
    dailyWords = n => say('{n} days in a row', { n });
    labelDays(flame?.hidden ? 0 : Number(flame?.querySelector('[data-hud-streak-n]').textContent));
}
export function paintStreak({ streak, played }, now = false) {
    labelDays(streak);
    if (!flame) return;
    flame.hidden = !streak;
    flame.classList.toggle('is-lit', played);
    if (!streak) return;
    const icon = flame.querySelector('img');
    icon.src = icon.dataset.src;
    flame.querySelector('[data-hud-streak-n]').textContent = streak;
    flame.href = played && window.ABS_USER ? '/profile' : '/extreme-diff';
    if (now && !matchMedia('(prefers-reduced-motion: reduce)').matches) icon.animate([{ transform: 'scale(1.9) rotate(-8deg)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.2, 1.4, 0.4, 1)' });
}
paintStreak(onThisDevice(dayNumber(Date.now())));
function paintAccountStreak(extreme, now) {
    if (!extreme) return;
    paintStreak({ streak: extreme.streak, saving: extreme.saving, played: extreme.counted ?? Boolean(extreme.game) }, now);
    // Finished here counts too, unless it was somebody else, whose account has that game already.
    const here = savedGame(extreme.day);
    freshFights(!extreme.game && (!finished(here) || Boolean(here.saved)));
}

// Where flying coins land: the BattlePoints counter, or the Rewards button on narrow screens.
function walletTarget() {
    const wallet = document.querySelector('[data-wallet]');
    const box = wallet?.getBoundingClientRect();
    if (box && box.width > 0) return wallet;
    return document.querySelector('[data-rewards-btn]') || chip;
}

// `from` is an element or a rectangle (a spot on screen that may be gone by now).
function rectOf(from) {
    if (from && typeof from.getBoundingClientRect === 'function') return from.getBoundingClientRect();
    if (from && typeof from.left === 'number') return from;
    return document.querySelector('.screen').getBoundingClientRect();
}

function flyCoins(from) {
    const target = walletTarget();
    if (!target) return;
    burst(rectOf(from), target.querySelector('img') || target, {
        land() {
            target.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: .35 },
                { transform: 'scale(1)' }], { duration: 120, easing: 'ease-out' });
        }
    });
}

export function rewardPill(from, text) {
    const pill = document.createElement('div');
    pill.className = 'reward-pill';
    pill.innerHTML = text;
    const box = rectOf(from);
    pill.style.left = `${Math.min(window.innerWidth - 120, Math.max(120, box.left + box.width / 2))}px`;
    pill.style.top = `${Math.max(70, box.top)}px`;
    document.body.appendChild(pill);
    setTimeout(() => pill.remove(), 1900);
}

// Shows a reward from the API (lib/rewards.js payload): the gain above `from`,
// BattlePoints flying into the counter, level-ups and new looks, and refreshes the HUD.
// `quiet`: the page says it all itself, so only the coins fly and the HUD changes.
export function showReward(reward, from = null, { quiet = false, fly = true } = {}) {
    if (!reward) return;
    const user = window.ABS_USER;
    if (user) {
        if (typeof reward.wallet === 'number') user.battlePoints = reward.wallet;
        if (reward.progression) Object.assign(user, { level: reward.progression.level, prestige: reward.progression.prestige ?? user.prestige, xp: reward.progression.xp, xpToNext: reward.progression.xpToNext, lifetimeXp: reward.progression.lifetimeXp ?? user.lifetimeXp });
        if (reward.economy) user.economy = reward.economy;
        paintChip(user);
        paintAccountStreak(reward.economy?.extreme, fly && reward.action === 'extreme_diff' && reward.coins > 0);
    }
    const parts = [];
    if (reward.coins) parts.push(`<b class="c"><img src="${COIN}" alt="" width="18" height="18">+${reward.coins}</b>`);
    if (reward.xp) parts.push(`<b class="x">+${reward.xp} XP</b>`);
    if (parts.length) {
        if (!quiet) rewardPill(from, parts.join(''));
        if (fly && reward.coins > 0) flyCoins(from);
    } else if (reward.capped) {
        toast('Daily BattlePoints limit reached for that. It still counts for quests.');
    }
    if (reward.leveledUp && reward.newLevel && !quiet) {
        setTimeout(() => { sfx.win(); toast(`Level ${reward.newLevel}! Level-up BattlePoints added.`); }, 900);
    }
    for (const [index, item] of (quiet ? [] : reward.unlocked || []).entries()) {
        setTimeout(() => { sfx.win(); toast(`New ${item.kind}: ${item.name}! Wear it from Rewards.`); }, 1600 + index * 2200);
    }
    document.dispatchEvent(new CustomEvent('abs:reward', { detail: reward }));
}

// Who is here, once it is known: the signed-in player with no dialog in the way, or null for a guest.
export const visitor = new Promise((resolve) => {
    document.addEventListener('abs:ready', ({ detail }) => resolve(detail), { once: true });
    document.addEventListener('abs:guest', () => resolve(null), { once: true });
});

// Score panels can submit before dialogs, while everything else waits for abs:ready.
export const scoreVisitor = new Promise(resolve => {
    document.addEventListener('abs:user', ({ detail }) => resolve(detail), { once: true });
    document.addEventListener('abs:guest', () => resolve(null), { once: true });
});

// What a guest writes before logging in waits in this tab: { text, anonymous, replyTo, to }. It's there until somebody is
// logged in with nothing left to ask them, because choosing a name loads the page again.
export function draft(key) {
    const at = `abs:draft:${key}`;
    let kept = null;
    try { kept = JSON.parse(sessionStorage.getItem(at)); } catch { /* storage is blocked */ }
    visitor.then((user) => { try { if (user) sessionStorage.removeItem(at); } catch { /* storage is blocked */ } });
    return { kept, keep(words) { try { sessionStorage.setItem(at, JSON.stringify(words)); return true; } catch { return false; } } };
}

// Extreme Diff games finished before signing in go to the account from whatever page the player lands on.
// The game's own page does it on its score screen (extreme-diff-pay.js).
async function saveGames(user, beforeChoice = false) {
    if (location.pathname !== '/one-ton' || location.hash === '#more') {
        let pending = false;
        try { pending = localStorage.getItem('abs-one-ton')?.includes('"pending":true'); } catch { /* unavailable */ }
        if (pending) {
            const ton = await import('./one-ton-save.js').catch(() => null);
            await ton?.syncTon(authApi, dayNumber(Date.now()), data => showReward(data, null, { quiet: true }));
        }
    }
    if ((!beforeChoice && !location.hash.startsWith('#continue-') && /^\/(extreme-diff$|(beat|score)\/)/.test(location.pathname)) || !user.economy?.extreme) return;
    const games = unsaved(user.economy.extreme.last, dayNumber(Date.now()));
    const rounds = roundsFor(user.economy.extreme);
    let pending = false;
    try { pending = localStorage.getItem('abs-rounds')?.length > 2; } catch { /* storage is blocked */ }
    if (!games.length && !rounds.length && !pending && location.pathname !== '/profile') return;
    const record = await import('./extreme-record.js').catch(() => null);
    record?.prepareRecord(loadAnimalIndex);
    if (!games.length && !rounds.length) {
        record?.syncRecord(authApi);
        return;
    }
    // The server pays only an extra round it knows the start of, and it may have been away when this one began.
    for (const { start, picks, animal } of rounds) {
        if (start) await authApi('allowance', { method: 'POST', body: { round: start, day: dayNumber(Date.now()), first: picks.find(Boolean), animal } });
    }
    const result = await authApi('extreme', { method: 'POST', body: { games, rounds } });
    if ((result.ok && result.body.data?.economy) || result.status === 400) record?.syncRecord(authApi);
    if (result.ok || result.status === 400) dropRounds(rounds);
    if (!result.ok || !result.body.data?.economy) return;
    markSaved(games);
    showReward(result.body.data);
    if (result.body.data.coins) toast(`Your Extreme Diff score is saved to your account.${result.body.data.number ? ` You’re Player ${result.body.data.number}.` : ''}`);
}

// So do the fights a guest picked (votes.js). Vote counts its own, and Versus shows what came in (abs:picks).
async function savePicks() {
    let kept = '';
    try { kept = localStorage.getItem('abs-pending-votes') || ''; } catch { /* storage is blocked */ }
    if (location.pathname === '/vote' || !kept.includes('"fight"')) return;
    const { flushPendingVotes } = await import('./votes.js');
    const came = { picks: 0, coins: 0, xp: 0, cards: 0 };
    let last = null;
    let levels = 0;
    came.picks = await flushPendingVotes(null, ({ reward, card }) => {
        came.coins += reward?.coins || 0;
        came.xp += reward?.xp || 0;
        came.cards += card ? 1 : 0;
        levels += reward?.leveledUp ? 1 : 0;
        last = reward || last;
    });
    if (!came.picks) return;
    if (last) showReward({ ...last, coins: came.coins, xp: came.xp, leveledUp: levels > 0, newLevel: last.progression.level });
    if (!document.dispatchEvent(new CustomEvent('abs:picks', { detail: came, cancelable: true }))) return;
    toast(`Your ${came.picks === 1 ? 'pick is' : `${came.picks} picks are`} on your account${came.coins ? `: ${came.coins} BattlePoints and ${came.xp} XP` : ''}.`);
}

// The stats on a profile wait for the games, the weekly table for the picks as well.
export const gamesSaved = visitor.then(async (user) => { if (user) await saveGames(user); });
export const waitingSaved = gamesSaved.then(async () => { if (await visitor) await savePicks(); });

// Who is signed in: { user, token }, with no user for a guest. A guest gets a plain answer too, so an error or a
// dropped connection is asked again rather than taken for one. Null when nobody answers.
// Only the cookie counts: a page brought back by Back still has its token from before a log-out or a new password.
async function askWho() {
    for (const wait of [0, 1000, 3000, 6000]) {
        if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
        const { ok, status, body } = await authApi('me', { token: null });
        if (ok) return body.data || {};
        if (status >= 400 && status < 500 && status !== 429) return {};
    }
    return null;
}

// The way in: "Sign up" on a device that never had an account, "Log in" on a player's.
function newHere() {
    try { return !localStorage.getItem('abs:been') && !localStorage.getItem('abs:in'); } catch { return false; }
}
export const wayIn = () => (newHere() ? 'Sign up' : 'Log in');
// It comes back to this very view: some pages keep the open tab or card in the address.
export const loginHere = (back = document.querySelector('[data-extreme]')?.dataset.resume || location.pathname + location.search + location.hash) => `/${newHere() ? 'signup' : 'login'}?returnTo=${encodeURIComponent(back)}`;

let recordUpload;
export const gamesUploaded = () => recordUpload;
function uploadRecords(user) {
    try {
        if (!Object.keys(localStorage).some(key => /^abs-record-/.test(key) ? localStorage.getItem(key)?.length > 2 :
            /^(abs-(?:(?:rare-(?:[a-z]{2}-)?|mystery-)(?:\d+|best)|bracket-\d+|zoom|common-best|wrong-size-best)|abs:beat)$/.test(key) && !localStorage.getItem('abs-record-mystery'))) return;
    } catch { return; }
    recordUpload = import('./game-record.mjs').then(m => m.syncGames(user, authApi, loadAnimalIndex)).catch(() => false);
}

async function signedIn(who) {
    const { user } = who;
    window.ABS_USER = user;
    quickStep(user, 'safe', measure);
    window.ABS_TOKEN = who.token || null;
    window.ABS_AUTH = 'user';
    // Attach the guest's first answer before either the score upload or the next round.
    // Keep the device limit in place after logout. Retries use the original start id.
    const prior = keptRounds().starts;
    const today = dayNumber(Date.now());
    if (prior && !prior.attached && (prior.day === today || (prior.day === today - 1 && calendarDay(+new Date(user.createdAt)) === today))) {
        const round = prior.starts[0];
        const first = prior.answers?.[round];
        if (first) {
            const result = await authApi('allowance', { method: 'POST', body: { round, first, day: prior.day, animal: prior.animals?.[round] } });
            if (result.ok && !result.body.data.stale) {
                keepStarts({ ...prior, attached: true });
                if (user.allowance) user.allowance = result.body.data;
            }
        }
    }
    keepAsking(true);
    const imported = await importGames(user, dayNumber(Date.now()), authApi).catch(() => null);
    uploadRecords(user);
    if (imported) {
        showReward(imported);
        const { counted, day, streak } = imported.economy.extreme;
        if (counted) import('./extreme-diff-remind.js').then(module => module.countedToday(day, streak)).catch(() => {});
    }
    document.dispatchEvent(new CustomEvent('abs:user', { detail: user }));
    paintChip(user);
    paintAccountStreak(user.economy?.extreme);
    if (user.needsPublicName && !(location.pathname === '/login' && new URLSearchParams(location.search).has('connect')) && !['/vs-chat', '/rare-spawn/chat', '/common-spawn/chat', '/join'].includes(location.pathname.replace(/\/$/, ''))) {
        const { chooseName } = await import('./choose-name.js').catch(() => ({}));
        if (chooseName && await chooseName(user, () => {
            document.dispatchEvent(new Event('abs:save-scores'));
            return Promise.allSettled([saveGames(user, true), savePicks(), ...savingScores]);
        })) return;
    }
    if (user.connectProvider && /^\/profile\/?$/.test(location.pathname)) {
        const spot = document.querySelector('[data-p-show] .pf-xp');
        if (spot) import('./connect-account.js').then(m => m.offerConnection(user, spot));
    }
    document.dispatchEvent(new CustomEvent('abs:ready', { detail: user }));
}

export function passwordSaved({ token, user }) {
    // The old bearer belongs to the session the password just ended.
    window.ABS_TOKEN = token || null;
    delete window.ABS_USER.needsPassword;
    window.ABS_USER.hasPassword = true;
    quickStep(window.ABS_USER, 'safe', measure);
    document.dispatchEvent(new CustomEvent('abs:password', { detail: user }));
}

export async function joinedHere() {
    const who = await askWho();
    if (!who?.user) return null;
    await signedIn(who);
    await saveGames(who.user);
    await savePicks();
    return who.user;
}

if (chip) {
    chip.href = loginHere();
    chip.addEventListener('click', () => { if (!window.ABS_USER) chip.href = loginHere(); });
    // Pages that need to know either way read window.ABS_AUTH ('user' | 'guest')
    // or listen for abs:user / abs:guest. abs:ready is a signed-in player with no dialog in the way.
    askWho().then(async (who) => {
        const user = who?.user;
        window.ABS_WEEK_FIGHT = user?.weekFight || who?.weekFight;
        if (!user) {
            window.ABS_AUTH = 'guest';
            if (who) paintBell(0);
            window.ABS_UNSURE = !who; // nobody answered, so this may be a player after all
            chip.classList.remove('signed-in', 'is-asking');
            if (who) keepAsking(false);
            paintGuestLevel();
            document.dispatchEvent(new CustomEvent('abs:guest'));
            if (!who) toast('The server isn’t answering. Refresh to see your account.');
            return;
        }
        await signedIn(who);
    });
}

// ---------------------------------------------------------------- a page that was left open

// Starts the page over, unless that would close a box or throw away something half typed.
export function freshPage() {
    // A box to tick says "on" as its value from the start, so only the tick counts there.
    const typed = (field) => field.offsetParent && (/^(checkbox|radio)$/.test(field.type) ? field.checked !== field.defaultChecked : field.value !== field.defaultValue);
    if (document.querySelector('dialog[open]') || [...document.querySelectorAll('input, textarea')].some(typed)) return;
    location.reload();
}

// For a moment after a release a late piece of the page can be missing. If nobody has touched the page yet it starts over,
// once an hour at most and only while the site answers. The pages a stream runs on (?auto) never do.
let touched = false;
for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, () => { touched = true; }, { capture: true, once: true });
addEventListener('vite:preloadError', () => {
    if (touched || /[?&]auto\b/.test(location.search)) return;
    try {
        if (Date.now() - sessionStorage.getItem('abs:again') < 36e5) return;
        sessionStorage.setItem('abs:again', Date.now());
    } catch { return; }
    setTimeout(async () => {
        const page = await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' }).catch(() => null);
        if (page?.ok && !touched) freshPage();
    }, 1500);
});

// Asks again who is here and what they have, and draws it in the header. Resolves the player. Null for a guest, when
// nobody answers, and when it is somebody else by now: then the page starts over.
export async function whoNow() {
    const who = await askWho();
    if (!who) return null;
    if (who.user?.id !== window.ABS_USER?.id) {
        // One player's page never waits for another. What a guest has half typed does count.
        if (window.ABS_USER && (who.user || elsewhere)) location.reload();
        else freshPage();
        return null;
    }
    if (!who.user) {
        const today = dayNumber(Date.now());
        paintStreak(onThisDevice(today));
        freshFights(!finished(savedGame(today)));
        return null;
    }
    if (window.ABS_USER.needsPublicName && !who.user.needsPublicName && document.querySelector('.name-dialog[open]')) {
        location.reload();
        return null;
    }
    if (!who.user.connectProvider) document.querySelector('[data-connect-account]')?.remove();
    window.ABS_TOKEN = who.token || null;
    if (!who.user.needsPassword) delete window.ABS_USER.needsPassword;
    quickStep(who.user, 'safe', measure);
    paintChip(Object.assign(window.ABS_USER, who.user));
    paintAccountStreak(who.user.economy?.extreme);
    return window.ABS_USER;
}

// Midnight may have passed, and today's fights may have been played in another tab or on the page that Back
// just left. A page about the day starts over. Anywhere else only the header is asked for again.
const dayNow = () => {
    const day = dayNumber(Date.now());
    const { streak, played } = onThisDevice(day);
    return `${day}:${savedGame(day)?.picks.length || 0}:${streak}:${played}`;
};
let shown = dayNow();
function catchUp(cameBack) {
    const moved = dayNow() !== shown;
    if (document.hidden || !window.ABS_AUTH || !(moved || cameBack || elsewhere)) return;
    shown = dayNow();
    if (!cameBack && document.querySelector('[data-extreme]')) return; // Extreme Diff keeps its own day up to date
    if (moved && document.querySelector('[data-daily-game], [data-rw], [data-profile]')) return freshPage();
    whoNow().then((player) => { if (player) elsewhere = false; });
}
let awaySince;
document.addEventListener('visibilitychange', () => {
    if (document.hidden) { awaySince = Date.now(); return; }
    const refresh = Boolean(window.ABS_USER && Date.now() - awaySince > 60000);
    awaySince = undefined;
    catchUp(refresh);
});
window.addEventListener('storage', ({ key }) => {
    if (/^abs-(extreme-diff|mystery|rare)-([a-z]{2}-)?\d+$/.test(key)) return catchUp(false);
    if (key !== 'abs:in' && key !== 'abs:name') return;
    elsewhere = true;
    catchUp(false);
});
window.addEventListener('pageshow', ({ persisted }) => { if (persisted) catchUp(true); });
