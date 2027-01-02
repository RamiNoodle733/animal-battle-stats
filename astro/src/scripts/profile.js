import { paintBadge } from '../lib/prize.mjs';
// A player's profile (pages/profile.astro). /profile is your own, with Settings (profile-settings.js) and
// titles to wear. /profile/<username> is anyone's, drawn from public data.
import { LABELS, MAX_SCORE, rankOf } from '../lib/extreme-diff.mjs';
import { BARS, weeksOf } from '../lib/extreme-diff-calendar.mjs';
import { dayNumber, onThisDevice, savedGame, untilNext } from '../lib/extreme-diff-day.mjs';
import { deviceRecord, prepareRecord, recordSaved } from './extreme-record.js';
import { extremeAnimals } from './extreme-animals.js';
import { grounds, goal, photo } from './ground.js';
import { WIN_KEEP } from '../lib/win-keep.mjs';
import { HELD } from '../lib/held.mjs';
import { paintSets } from './win-sets.js';
import { stand } from './levels.js';
import { drawStage, drawXp } from './player-stage.js';
import { vipNumber } from './player-link.js';
import { addedHtml, askRivals, formHtml, listen, ranked, rowHtml, waiting } from './rivals.js';
import { artVars, authApi, escapeHtml as esc, waitingSaved, gamesUploaded, loadAnimalIndex, loginHere, tagHtml, toast, visitor } from './site.js';
import { measure } from './analytics.js';
import { loadGame, trainerHtml } from './roblox-trainer.js';
import { sfx } from './sfx.js';

const root = document.querySelector('[data-profile]');
const $ = (selector) => root.querySelector(selector);
const requestedGame = new URLSearchParams(location.search).get('game');
const publicName = decodeURIComponent(location.pathname.split('/')[2] || '');
const own = !publicName;
let yours = own; // whoever is looking is the player it's about: also on their own public link
const count = (value) => Number(value || 0).toLocaleString('en-US');
const touch = matchMedia('(pointer: coarse)');
const thumbs = JSON.parse(document.getElementById('card-thumbs').textContent);
let player = null; // whose profile it is, as the server sent it
let animals = new Map(); // by slug, and by name in small letters
let settings = null; // the owner's tools, once they are needed

/* ---------------------------------------------------------------- who it is */

function paintWho() {
    const name = player.displayName || player.username;
    document.title = `${name} | Animal Battle Stats`;
    // Your own title and frame come with the economy; everyone else's are public fields.
    const { title, frame, place } = own ? player.economy : player;
    const animal = animals.get(String(player.profileAnimal || '').toLowerCase());
    drawStage(root, { name, title, frame, animal, place, set: player.set, level: player.level || 1, prestige: player.prestige, nobody: own ? '<button class="btn" type="button" data-p-pick>Pick your animal</button>' : '' });
    if (import.meta.env.PUBLIC_ABS_VIP === 'on') {
        if (player.vip) {
            $('[data-p-name]').classList.add('prize-name');
            const badge = $('[data-p-title]');
            badge.hidden = false;
            badge.replaceChildren(vipNumber(player.vipNumber), title ? ' · ' + title : '');
        }
        import('./vip-profile.js').then(({ profile }) => profile($('[data-membership]'), player, own));
    }
    drawXp($('[data-p-xpbar]'), $('[data-p-xptext]'), Number(player.xpProgress ?? player.xp) || 0, Number(player.xpNeeded || player.xpToNext) || 0);
    $('[data-ground-next]').textContent = goal(player);
    if (own) paintPlaces(place);
    paintPrestige();
    const joined = player.createdAt ? `joined ${new Date(player.createdAt).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}` : '';
    const staff = { admin: 'ABS admin', moderator: 'ABS moderator' }[player.role];
    const about = [player.hidden || player.username === name ? '' : `@${player.username}`, staff, player.prestige ? `Prestige ${player.prestige}` : '', joined].filter(Boolean).join(', ');
    $('[data-p-meta]').textContent = (about[0]?.toUpperCase() ?? '') + about.slice(1);
    $('[data-p-rbx]').hidden = !player.robloxLinked;
    $('[data-p-number]').hidden = !player.number;
    if (player.number) $('[data-p-number]').innerHTML = tagHtml(player.number);
}

// Also on your own public link, where only your account knows that the next badge is ready.
function paintPrestige() {
    const next = yours && player.nextPrestige;
    $('[data-p-prestige]').hidden = !next;
    if (next) paintBadge($('[data-p-prestige] .pf-level'), next.level, next.prestige);
}

$('[data-p-prestige-btn]').onclick = async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
        const { openPrestige } = await import('./prestige.js');
        await openPrestige(player, data => {
            Object.assign(player, data, { coins: data.battlePoints, xpProgress: data.xp, xpNeeded: data.xpToNext, nextPrestige: data.nextPrestige });
            paintWho();
            settings?.update(player);
        });
    } catch {
        toast('Couldn’t open prestige. Try again.');
    } finally {
        button.disabled = false;
    }
};

function paintPlaces(place) {
    const strip = $('[data-places]');
    strip.parentElement.hidden = false;
    const key = player.level + ':' + Boolean(player.economy.gold);
    if (strip.dataset.level !== key) {
        strip.dataset.level = key;
        const places = WIN_KEEP && player.economy.gold ? [{ slug: 'gold', name: 'Gold arena' }, ...grounds] : grounds;
        strip.innerHTML = places.map(item => {
            const locked = !player.prestige && item.level > player.level;
            return `<button type="button" data-place="${item.slug}" ${locked ? 'disabled' : ''} style="background-image:linear-gradient(#0002,#000b),url('${photo(item.slug)}')">
                ${item.name}${locked ? `<small>Level ${item.level}</small>` : ''}</button>`;
        }).join('');
    }
    for (const button of strip.children) button.setAttribute('aria-pressed', String(button.dataset.place === place));
    const chosen = strip.querySelector('[aria-pressed="true"]');
    if (chosen) strip.scrollLeft = chosen.offsetLeft - (strip.clientWidth - chosen.clientWidth) / 2;
}

$('[data-places]').addEventListener('click', async event => {
    const button = event.target.closest('[data-place]');
    const strip = event.currentTarget;
    if (!button || strip.ariaBusy === 'true') return;
    strip.ariaBusy = 'true';
    const slug = button.dataset.place;
    if (await stand(button, slug)) {
        player.economy.place = slug;
        player.economy.pickedPlace = true;
        paintWho();
        if (list) paintRivals();
        strip.nextElementSibling.textContent = `${button.textContent.trim()} saved.`;
    }
    strip.ariaBusy = 'false';
    button.focus({ preventScroll: true });
});

/* ---------------------------------------------------------------- what to do next */

const scoreOn = (day) => player.extreme.days.find(([played]) => played === day)?.[1] ?? null;
// The looking player's own score today: their account's, or the game finished on this device. Undefined while the
// game here is on an account and it isn't known yet whose.
let mine = null;

function paintNow() {
    if (mine === undefined) return;
    const { day, streak, saving, best, played } = player.extreme;
    const theirs = scoreOn(day);
    const name = player.displayName;
    const go = (words, href = '/extreme-diff') => `<a class="btn btn-gold btn-lg" href="${esc(href)}">${words}</a>`;
    let say = '';
    let act = '';
    if (yours && theirs !== null) {
        act = '<button class="btn btn-gold btn-lg" type="button" data-p-dare>Challenge a friend</button>';
        say = `New fights in ${untilNext(Date.now())}.`;
    } else if (yours) {
        act = go('Play today’s 7 fights');
        say = saving ? `You missed a day. Play now and your shield saves your ${streak}-day streak.`
            : player.extreme.calendar?.includes(day) ? 'Today already counts.'
            : streak ? `Play today to make it ${streak + 1} days in a row.` : best > 1 ? `Your best streak is ${best} days. Start a new one.` : '';
    } else if (theirs === null) {
        if (mine === null) act = go('Play today’s 7 fights');
        say = mine !== null ? `You got ${mine} today. ${name} hasn’t played yet.` : played ? `${name} hasn’t played today. Set the score to beat.` : '';
    } else if (mine === null) {
        act = go(`Beat ${theirs}`, `/beat/${player.username}`);
        say = `${name} got ${theirs} today. You get the same 7 fights.`;
    } else {
        say = `You got ${mine}, ${name} got ${theirs}. ${mine > theirs ? 'You’re up today.' : mine < theirs ? `${name} is up today.` : 'Dead even.'}`;
    }
    $('[data-p-now]').innerHTML = `${say ? `<p>${esc(say)}</p>` : ''}${act}`;
}

/* ---------------------------------------------------------------- rivals */

// Your own list, today's scores first.
let list = null;
const named = (name) => animals.get(String(name || '').toLowerCase());
function paintRivals() {
    const { rivals, added } = list;
    const [, score, grades] = player.extreme.days.find(([day]) => day === player.extreme.day) || [];
    const me = { me: true, today: grades ? { score, grades } : null };
    $('[data-p-rivals]').hidden = false;
    $('[data-p-rivals-why]').hidden = rivals.length > 0;
    $('[data-p-rivals-rows]').innerHTML = (rivals.length ? ranked([me, ...rivals]).map((person) => rowHtml(person, named(person.me ? player.profileAnimal : person.animal))).join('') : '')
        + waiting(added).map((person) => addedHtml(person, named(person.animal))).join('');
    $('[data-p-rivals-form]').innerHTML = formHtml();
}
async function loadRivals() {
    list = await askRivals();
    if (!list) return;
    paintRivals();
    if (location.hash === '#rivals') $('[data-p-rivals]').scrollIntoView();
}
if (own) listen($('[data-p-rivals]'), (now) => { list = now; paintRivals(); });

// Somebody else's profile: who won more of the days you both played, and one tap to make it a rivalry.
// looking: the player reading it, or null for a guest.
function paintVersus(looking) {
    const { you, username, displayName: name } = player;
    const box = $('[data-p-versus]');
    box.hidden = player.hidden || looking?.username === username || (Boolean(looking) && !you);
    if (box.hidden) return;
    if (!looking) {
        box.innerHTML = `<a class="link" href="/signup?returnTo=${encodeURIComponent(`/profile/${username}`)}">Sign up to add ${esc(name)} as a rival</a>`;
        return;
    }
    const met = you.won + you.lost + you.tied;
    box.innerHTML = `${met ? `<p class="pf-line"><span>You</span><b>${you.won}–${you.lost}</b><span>${esc(name)}</span><small>${met} day${met === 1 ? '' : 's'} you both played${you.tied ? `, ${you.tied} tied` : ''}</small></p>` : ''}
        ${you.rival ? `<button class="pf-drop" type="button" data-rival-drop="${esc(username)}">Remove from your rivals</button>` : `<button class="btn" type="button" data-rival-add="${esc(username)}">Add as a rival</button>`}`;
}
if (!own) listen($('[data-p-versus]'), ({ rivals }) => {
    player.you.rival = rivals.some(({ username }) => username === player.username);
    paintVersus(window.ABS_USER);
});

/* ---------------------------------------------------------------- Extreme Diff, day by day */

const SHORT = { extreme: 'Extreme', high: 'High', mid: 'Mid', low: 'Low', no: 'No', draw: 'Draw', loss: 'Lost', none: 'AFK' };

function dayHtml({ day, daily, state, score, grades, run, link: linked }) {
    const at = `class="pf-day is-${state}${run ? ' is-run' : ''}${linked ? ' is-link' : ''}"`;
    const number = `<b>${day + 1}</b>`;
    if (daily) return `<span ${at} role="img" aria-label="Day ${day + 1}, daily game finished"><img src="/images/ui/icons/check.svg" alt="" />${number}</span>`;
    if (state === 'played') {
        const bars = grades.map((grade) => `<i class="g-${grade}" style="--tall:${BARS[grade]}"></i>`).join('');
        return `<button ${at} type="button" data-day="${day}" aria-pressed="false" aria-label="Day ${day + 1}, ${score} points"><b>${score}</b><span class="pf-bars" aria-hidden="true">${bars}</span></button>`;
    }
    if (state === 'today') return own ? `<a ${at} href="/extreme-diff" aria-label="Play day ${day + 1}">${number}<small>Play</small></a>` : `<span ${at} title="Not played yet">${number}<small>Today</small></span>`;
    if (state === 'saved') return `<span ${at} title="Missed. The shield saved the streak."><img src="/images/ui/icons/shield.svg" width="20" height="20" alt="Streak saved" />${number}</span>`;
    return `<span ${at}>${number}</span>`;
}

function showDay(day) {
    const { extreme } = player;
    for (const button of root.querySelectorAll('[data-day]')) button.setAttribute('aria-pressed', String(Number(button.dataset.day) === day));
    const cell = weeksOf(extreme.days, extreme.day).flat().find((each) => each.day === day);
    if (!cell?.grades) return;
    const when = day === extreme.day ? ', today' : day === extreme.day - 1 ? ', yesterday' : '';
    $('[data-p-day]').innerHTML = `<p><b>${rankOf(cell.score, cell.grades).title}</b><span>Day ${day + 1}${when}</span></p>
        <ol aria-label="The seven fights">${cell.grades.map((grade) => `<li class="g-${grade}" title="${LABELS[grade]}">${SHORT[grade]}</li>`).join('')}</ol>`;
}

function paintDays() {
    const { day, days, streak, best, played, top, average } = player.extreme;
    const numbers = [...(played ? [[top, `Best of ${MAX_SCORE}`]] : []), streak ? [streak, 'Days in a row'] : [best, 'Best streak']];
    $('[data-p-nums]').hidden = !played && !streak && !best;
    $('[data-p-nums]').innerHTML = numbers.map(([value, label]) => `<div><dt>${label}</dt><dd>${count(value)}</dd></div>`).join('');
    $('[data-p-none]').hidden = Boolean(played || streak);
    $('[data-p-none]').textContent = own ? 'Win seven fights by as little as you can. Every day you play fills a square.' : `${player.displayName} hasn’t played yet.`;
    $('[data-p-weeks]').innerHTML = weeksOf(days, day, streak, player.extreme.calendar).map((week) => `<div class="pf-week">${week.map(dayHtml).join('')}</div>`).join('');
    if (days.length) showDay(days.at(-1)[0]);
    $('[data-p-all]').hidden = played < 2;
    $('[data-p-all]').textContent = `${count(played)} days played, ${average} on average.${streak && best > streak ? ` Best streak: ${best} days.` : ''}`;
}

/* ---------------------------------------------------------------- titles, mains and cards */

function paintTitles() {
    const { titles, nextTitle: next } = player;
    const worn = own ? player.economy.title : player.title;
    $('[data-p-titles]').hidden = !titles.length && !next;
    const plate = ({ id, name, desc }) => (own
        ? `<li><button class="pf-plate" type="button" data-wear="${id}" aria-pressed="${name === worn}"><b>${esc(name)}</b><small>${esc(desc)}</small><em>${name === worn ? 'Wearing it' : 'Wear it'}</em></button></li>`
        : `<li><span class="pf-plate"><b>${esc(name)}</b><small>${esc(desc)}</small></span></li>`);
    const locked = next && `<li><span class="pf-plate is-next"><b>${esc(next.name)}</b><small>${esc(next.desc)}</small>${next.need > 1 ? `<span class="pf-mini" role="img" aria-label="${next.have} of ${next.need}"><i style="--full:${Math.min(1, next.have / next.need).toFixed(3)}"></i></span><small>${count(next.have)} of ${count(next.need)}</small>` : ''}</span></li>`;
    $('[data-p-plates]').innerHTML = titles.map(plate).join('') + (locked || '');
}

$('[data-p-plates]').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-wear]');
    if (!button) return;
    const off = button.getAttribute('aria-pressed') === 'true';
    button.disabled = true;
    const result = await authApi('equip', { method: 'POST', body: { kind: 'title', item: off ? null : button.dataset.wear } });
    button.disabled = false;
    if (!result.ok) { sfx.error(); toast(result.body.error || 'That did not work. Try again.'); return; }
    sfx.select();
    const updated = result.body.data.economy;
    // A title change has no new round data. Keep the private unlock and
    // selection until the next full profile read.
    if (WIN_KEEP && player.economy.gold) Object.assign(updated, { gold: true, place: player.economy.place });
    player.economy = updated;
    paintWho();
    paintTitles();
});

function paintMains() {
    const mains = player.mains.map((main) => ({ ...main, animal: animals.get(main.slug) })).filter((main) => main.animal);
    $('[data-p-mains]').hidden = !mains.length;
    $('[data-p-mains-list]').innerHTML = mains.map(({ animal, count: won }) => `<li><a${animal.f ? '' : ` href="/stats/${animal.s}"`}${animal.g === 'sea' ? ' class="is-water"' : ''}><span class="pf-box"><img class="animal-art" src="${animal.m}" alt="" style="${artVars(animal)}" loading="lazy" decoding="async" /></span><b>${esc(animal.n)}</b><small>Won ${won}</small></a></li>`).join('');
}

function paintCards() {
    const { collection } = player;
    if (HELD && !player.hidden) showHeld(player).catch(() => {});
    if (!player.hidden) paintSets($('[data-win-sets]'), collection.kept, { profile: true, other: own ? null : player.username });
    const best = collection.best.filter((card) => thumbs[card.slug]);
    $('[data-p-cards]').hidden = player.hidden || !best.length;
    $('[data-p-cards-n]').textContent = count(collection.count);
    $('[data-p-cards-link]').href = own ? '/collection' : `/collection?u=${encodeURIComponent(player.username)}`;
    $('[data-p-cards-link]').innerHTML = best.map((card) => {
        const won = WIN_KEEP && card.rim ? ` data-win-rim="${esc(card.rim)}" title="won with ${card.hp} HP left"` : '';
        return `<img src="/images/cards/${card.slug}-thumb.webp?v=${thumbs[card.slug]}" alt="${esc(card.name)}"${won} width="360" height="504" loading="lazy" />`;
    }).join('');
}

async function showHeld(who) {
    const link = $('[data-p-held]');
    const { held, monthName, pictures } = await import('./held.js');
    if (player !== who || !link?.isConnected) return;
    const row = await held(own ? { mine: 1 } : { player: who.username });
    if (player !== who || !link.isConnected) return;
    link.hidden = !row?.count;
    if (row?.count) link.replaceChildren('Holds ' + count(row.count) + (row.count === 1 ? ' animal' : ' animals') +
        ' in ' + monthName(row.month), pictures(row, animals));
}

// Progress in the Roblox game, and the Roblox name if they chose to show it.
async function paintGame() {
    const { roblox } = player;
    if (own || !roblox?.game || player.hidden) return;
    const game = await loadGame().catch(() => null);
    if (!game) return;
    const who = roblox.account ? { name: roblox.account.displayName || roblox.account.username, username: roblox.account.username } : null;
    $('[data-p-game-body]').innerHTML = trainerHtml(game, roblox.game, { who, days: player.extreme.streak, at: roblox.at });
    $('[data-p-game]').hidden = false;
}

/* ---------------------------------------------------------------- sharing */

async function send(words, url, what) {
    if (navigator.share && touch.matches) {
        try {
            await navigator.share({ text: words, url });
            measure('share', { method: 'native', content_type: what });
            return;
        } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try {
        await navigator.clipboard.writeText(`${words}\n${url}`);
        toast('Copied. Paste it to a friend.');
        measure('share', { method: 'copy', content_type: what });
    } catch { prompt('Copy this link', url); }
}
function shareProfile() {
    const { days, streak, top, played } = player.extreme;
    // The day of the newest score, so a chat app draws a new picture when there is one (server/player-links.js).
    const url = `${location.origin}/profile/${player.username}${days.length ? `?d=${days.at(-1)[0] + 1}` : ''}`;
    const whose = yours ? 'My' : `${player.displayName}’s`;
    send(streak > 1 ? `${whose} daily games on Animal Battle Stats, ${streak} days in a row.`
        : played ? `${whose} best Extreme Diff score is ${top} of ${MAX_SCORE}. Beat it.` : `${whose} Animal Battle Stats profile`, url, 'profile');
}
function shareToday() {
    const { day } = player.extreme;
    const score = scoreOn(day);
    send(`I got ${score}/${MAX_SCORE} on EXTREME DIFF day ${day + 1}. Same 7 fights, beat me.`, `${location.origin}/beat/${player.username}?d=${day + 1}`, 'extreme_diff');
}
$('[data-p-share]').addEventListener('click', shareProfile);
$('[data-p-show]').addEventListener('click', (event) => {
    if (event.target.closest('[data-p-dare]')) shareToday();
    if (event.target.closest('[data-p-pick]')) openSettings('animal', { push: true });
});

/* ---------------------------------------------------------------- settings, the owner's only */

async function openSettings(tab, { push = false } = {}) {
    const { makeSettings } = await import('./profile-settings.js');
    settings ||= makeSettings({ root, player, onChange(fields) {
        if (WIN_KEEP && player.economy.gold && fields.economy) Object.assign(fields.economy, { gold: true, place: player.economy.place });
        player = { ...player, ...fields };
        Object.assign(window.ABS_USER, { displayName: player.displayName, profileAnimal: player.profileAnimal });
        paint();
    } });
    if (push) history.pushState({ settings: true }, '', tab === 'settings' ? '/profile#settings' : '/profile?tab=' + tab);
    $('[data-p-show]').hidden = true;
    $('[data-p-settings-view]').hidden = false;
    scrollTo(0, 0);
    root.closest('main').scrollTop = 0;
    settings.show(tab);
}
function closeSettings() {
    $('[data-p-settings-view]').hidden = true;
    $('[data-p-show]').hidden = false;
    root.closest('main').scrollTop = 0;
    scrollTo(0, 0);
    $('[data-p-settings]').focus({ preventScroll: true });
}
const TABS = ['edit', 'animal', 'roblox', 'account'];
const tabInAddress = () => location.hash === '#settings' ? 'settings' : TABS.find((tab) => tab === new URLSearchParams(location.search).get('tab'));
if (own) $('[data-p-settings]').addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    openSettings('settings', { push: true });
});
$('[data-p-back]').addEventListener('click', () => {
    if (history.state?.settings) return history.back();
    history.replaceState(null, '', '/profile');
    closeSettings();
});
if (own) window.addEventListener('popstate', () => {
    if (player) tabInAddress() ? openSettings(tabInAddress()) : closeSettings();
});

/* ---------------------------------------------------------------- loading */

function paint() {
    paintWho();
    paintNow();
    paintDays();
    paintTitles();
    paintMains();
    paintCards();
    $('[data-p-share]').hidden = Boolean(player.hidden || player.requiresUsernameChange);
    $('[data-p-settings]').hidden = !own;
}
$('[data-p-weeks]').addEventListener('click', (event) => {
    const button = event.target.closest('[data-day]');
    if (button) showDay(Number(button.dataset.day));
});

function missing(title, text) {
    root.dataset.state = 'missing';
    $('[data-p-empty]').hidden = false;
    $('[data-p-empty-title]').textContent = title;
    $('[data-p-empty-text]').textContent = text;
}

// Private moderation data comes from the role-checked admin API, apart from the public profile.
async function loadStaffView(role) {
    if (!['admin', 'moderator'].includes(role)) return;
    const result = await authApi(`admin&op=player&name=${encodeURIComponent(player.hidden ? publicName : player.username)}`);
    const about = result.ok && result.body.data;
    if (!about) return;
    const date = (value) => (value ? new Date(value).toLocaleString() : 'Not recorded');
    $('[data-p-staff-summary]').textContent = `@${about.username}${about.shownAs && about.shownAs !== about.username ? ' · ' + about.shownAs : ''} · ${about.role || 'user'}${about.owner ? ' · Owner' : ''} · Joined ${date(about.createdAt)} · Last login ${date(about.lastLogin)}`;
    $('[data-p-staff-status]').textContent = [about.hidden ? `Name hidden (${about.shownAs})` : 'Name visible', about.mutedUntil ? `Muted until ${date(about.mutedUntil)}` : 'Not muted', about.reason, about.mutedReason].filter(Boolean).join(' · ');
    $('[data-p-manage]').href = `/admin?filter=all&q=${encodeURIComponent(about.username)}`;
    $('[data-p-staff]').hidden = false;
    if (role === 'admin') {
        $('[data-p-events]').href = `/community#events/${encodeURIComponent(about.username)}`;
        $('[data-p-events]').hidden = false;
    }
    if (about.private) {
        const { showOwnerDetails } = await import('./owner-profile.js');
        showOwnerDetails($('[data-p-private]'), about);
    }
}

let recordRequest;
async function loadRecord() {
    if (yours) {
        await waitingSaved;
        await recordSaved();
        await gamesUploaded();
    }
    const suffix = own ? '' : '&username=' + encodeURIComponent(publicName);
    const [result, more, { showRecord }] = await Promise.all([
        authApi('record' + suffix), authApi('game-record' + suffix), import('./profile-record.js')
    ]);
    const stats = result.ok && result.body.data;
    const streak = yours ? window.ABS_USER?.economy?.extreme?.streak ?? player.extreme.streak : player.extreme.streak;
    const games = (more.ok && more.body.data) || {};
    if (stats?.grades || Object.keys(games).length) showRecord($('[data-p-record]'), stats || {}, animals, streak, yours, false, games, requestedGame);
}

async function guest() {
    if (window.ABS_UNSURE) return loadOwn();
    const [{ showRecord }, { deviceGames, prepareGames }] = await Promise.all([
        import('./profile-record.js'), import('./game-record.mjs'), prepareRecord(loadAnimalIndex)
    ]);
    await prepareGames(loadAnimalIndex);
    const games = deviceGames();
    const stats = deviceRecord();
    const { streak } = onThisDevice(dayNumber(Date.now()));
    if (!stats.rounds && !streak && !Object.keys(games).length) return location.replace(loginHere());
    root.dataset.state = 'guest';
    paintSets($('[data-win-sets]'), stats.kept, { profile: true, device: Boolean(Object.keys(stats.kept || {}).length) });
    showRecord($('[data-p-record]'), stats, animals, streak, true, true, games, requestedGame);
}

async function loadPublic() {
    const result = await authApi(`user&username=${encodeURIComponent(publicName)}`);
    if (!result.ok) return result.status === 404 ? missing('Player not found', `No player is called ${publicName}.`) : missing('Profile unavailable', 'This profile could not load. Refresh the page to try again.');
    player = result.body.data.user;
    root.dataset.state = 'public';
    const today = player.extreme.day;
    const here = savedGame(today);
    mine = here?.saved ? undefined : here?.score ?? null;
    paint();
    paintGame();
    const looking = await visitor;
    yours = looking?.username === player.username;
    $('[data-p-settings]').hidden = !yours;
    if (yours) player.nextPrestige = looking.nextPrestige;
    paintPrestige();
    loadRecord();
    const saved = looking?.economy?.extreme?.game;
    if (saved?.day === today) mine = saved.score;
    else mine = looking && here?.saved ? null : here?.score ?? null; // null: somebody else's, played on this device
    paintNow();
    paintVersus(looking);
    loadStaffView(looking?.role);
}

if (own) document.addEventListener('abs:password', ({ detail }) => {
    Object.assign(player, detail, { hasPassword: true });
    delete player.needsPassword;
    settings?.update(player);
    for (const card of root.querySelectorAll('.safe-name')) {
        if (!card.querySelector('[type=submit]')?.disabled) card.parentElement.remove();
    }
});

function offerPassword() {
    if (player.needsPassword && !$('[data-safe-slot]')) {
        const slot = document.createElement('div');
        slot.dataset.safeSlot = '';
        $('[data-p-show]').prepend(slot);
        import('./safe-name.js').then(({ safeName }) => safeName(slot, { vip: player.vip }));
    }
}
if (own) window.addEventListener('pageshow', ({ persisted }) => {
    if (persisted && player?.vip) offerPassword();
});

let paidMeanwhile = false; // a score was saved while the profile was still on its way
async function loadOwn() {
    if (WIN_KEEP) {
        await waitingSaved;
        await recordSaved();
    }
    const result = await authApi('profile');
    if (!result.ok) return result.status === 401 ? location.replace(loginHere()) : missing('Profile unavailable', 'Your profile could not load. Refresh this page to try again.');
    player = result.body.data.user;
    root.dataset.state = 'own';
    offerPassword();
    if (paidMeanwhile) {
        paidMeanwhile = false;
        return loadOwn();
    }
    paint();
    loadRivals();
    recordRequest ||= loadRecord();
    if (settings) return settings.update(player);
    // Sign-in providers come back here with what happened. An account whose name must change goes straight to it.
    const params = new URLSearchParams(location.search);
    for (const [name, label] of [['google', 'Google'], ['github', 'GitHub'], ['roblox', 'Roblox']]) {
        if (params.get(`${name}_error`)) toast(params.get('message') || `${label} linking failed.`);
        else if (params.get(`${name}_linked`) === '1') toast(`${label} account connected`);
    }
    const welcome = params.get('roblox_welcome') === '1';
    if (welcome) toast('Welcome! Your account is ready. Pick a profile animal.');
    const tab = welcome ? 'animal' : tabInAddress() || (player.requiresUsernameChange ? 'edit' : null);
    if (location.search && !requestedGame) history.replaceState(null, '', tab === 'settings' ? '/profile#settings' : tab ? `/profile?tab=${tab}` : '/profile');
    if (tab) openSettings(tab);
}
// Games finished before signing in are being saved while this page opens (site.js): draw it again with them.
if (own) document.addEventListener('abs:reward', ({ detail }) => {
    if (detail?.action !== 'extreme_diff') return;
    if (player) loadOwn(); else paidMeanwhile = true;
});

extremeAnimals().then((list) => {
    if (list.length) $('[data-p-record]').dataset.roster = list.length;
    animals = new Map(list.flatMap((animal) => [[animal.s, animal], [animal.n.toLowerCase(), animal]]));
    if (!own) return loadPublic();
    return visitor.then((user) => (user ? loadOwn() : guest()));
});
