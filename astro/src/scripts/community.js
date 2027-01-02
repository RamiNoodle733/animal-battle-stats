import { badgeAttrs, medal } from '../lib/prize.mjs';
// Community hub. Arena view: discussion, fan favorites, animal records, the
// comment feed, the player leaderboard, the Roblox game panel and site numbers.
// World stats view (community-stats.js): who is online, the visitor globe and
// the site's activity in depth. All user text is escaped.
import { authApi, scoreVisitor, visitor, waitingSaved, loadAnimalIndex, escapeHtml, toast } from './site.js';
import { measure } from './analytics.js';
import { sfx } from './sfx.js';
import { mountStats } from './community-stats.js';
import { person } from './person.js';
import { mountComments } from './comments.js';
import { guestLevel, levelOf } from '../lib/guest-level.mjs';
import { canQuick } from '../lib/one-tap.mjs';
import { dayNumber, onThisDevice } from '../lib/extreme-diff-day.mjs';
import { FIRST, began, weekOf, weekEnd } from '../lib/week.mjs';
import { answerEarly } from './early-tap.js';
import { highest } from './ground.js';
import { rankedName, playerName } from './player-link.js';
import { HELD } from '../lib/held.mjs';
import { ordinal, passLine } from '../lib/week-standing.mjs';

const hub = document.querySelector('[data-hub]');
const animalsPromise = loadAnimalIndex().then((list) => new Map(list.map((animal) => [animal.n.toLowerCase(), animal])));

function headers(json = false) {
    const result = { 'X-Clock': String(new Date().getTimezoneOffset()), Accept: 'application/json' };
    if (json) result['Content-Type'] = 'application/json';
    if (window.ABS_TOKEN) result.Authorization = `Bearer ${window.ABS_TOKEN}`;
    return result;
}

async function getJson(url, signal) {
    const response = await fetch(url, { signal, credentials: 'same-origin', headers: headers() });
    if (!response.ok) throw new Error(`${response.status}`);
    return response.json();
}

function compact(value) {
    return Number(value || 0).toLocaleString('en-US', { notation: value >= 100000 ? 'compact' : 'standard', maximumFractionDigits: 1 });
}

const fmt = (value) => Number(value || 0).toLocaleString('en-US');

// ---------------------------------------------------------------- views and tabs

// Two views: the Arena (three columns) and World stats. Phones show one column
// at a time; Players and Stats get their own top-level tabs there.
const statsRoot = hub.querySelector('[data-view-pane="stats"]');
let stats = null;
function showView(name, { remember = true } = {}) {
    hub.dataset.view = name;
    hub.querySelectorAll('.hub-views [data-view-tab]').forEach((tab) => tab.setAttribute('aria-pressed', String(tab.dataset.viewTab === name)));
    hub.querySelectorAll('[data-view-pane]').forEach((pane) => { pane.hidden = pane.dataset.viewPane !== name; });
    if (name === 'stats') {
        stats ||= mountStats(statsRoot, { person });
        stats.start();
    } else stats?.stop();
    if (remember) history.replaceState(history.state, '', name === 'stats' ? `${location.pathname}#stats` : location.pathname);
}
function showHub(name, mid = began(Date.now()) ? 'week' : 'all') {
    hub.dataset.show = name;
    hub.querySelectorAll('[data-hub-tab]').forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.hubTab === name)));
    if (name === 'stats') { showView('stats', { remember: !/^#(events|live)(?:\/|$)/.test(location.hash) }); return; }
    if (hub.dataset.view !== 'arena') showView('arena', { remember: false });
    if (name === 'players') showMid(mid);
    if (name === 'comments' || name === 'roblox') showSide(name);
    if (!smallScreen.matches) loadColumns();
}
const smallScreen = matchMedia('(max-width: 1100px)');
// A long name gets smaller letters until it fits on one line (.pname b in pages/community.astro). --word is how wide it is in its own
// letter height, --beside what the marks behind it need. On a gold plate they move under the name instead.
function fitNames(list) {
    const names = list.querySelectorAll('.pname b');
    if (!names.length) return;
    const { fontWeight, fontFamily } = getComputedStyle(names[0]);
    const font = fontWeight + ' 100px ' + fontFamily;
    const ruler = document.createElement('canvas').getContext('2d');
    const fit = () => {
        ruler.font = font;
        for (const name of names) {
            const cell = name.closest('.pname');
            name.style.setProperty('--word', (ruler.measureText(name.firstChild.data).width / 100).toFixed(2));
            name.style.setProperty('--beside', (cell.querySelector('.prize-name') ? 32 : cell.querySelectorAll('img').length * 22) + 'px');
        }
    };
    fit();
    if (!document.fonts.check(font)) document.fonts.load(font).then(fit, () => {});
}

let board;
const rankingTabs = ['trending', 'leaders', 'week', 'all', ...(HELD ? ['held'] : [])];
let heldRequest;
const visited = new Set();
function showMid(name) {
    heldRequest?.abort();
    hub.querySelectorAll('[data-mid-tab]').forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.midTab === name)));
    const players = name === 'all' || name === 'week';
    hub.querySelectorAll('[data-mid]').forEach((pane) => { pane.hidden = pane.dataset.mid !== (players ? 'players' : name); });
    if (players && !board) showLeague();
    if (players && board?.name !== name) openBoard(name);
    if (HELD && name === 'held') {
        heldRequest = new AbortController();
        showHeld(hub.querySelector('[data-mid="held"]'), heldRequest.signal).catch(() => {});
    }
    if (!visited.has(name) && name === 'trending') loadFavorites();
    if (!visited.has(name) && name === 'leaders') loadLeaders();
    visited.add(name);
}

async function showHeld(box, signal) {
    box.textContent = 'Loading…';
    try {
        const [{ held, countHeld, monthName, pictures }, { stillFree }] = await Promise.all([import('./held.js'), import('./still-free.js')]);
        if (signal.aborted || !box.isConnected) return;
        const { extremeAnimals } = await import('./extreme-animals.js');
        const [table, list] = await Promise.all([held({}, signal), extremeAnimals()]);
        if (signal.aborted || !box.isConnected) return;
        const animals = new Map(list.map(a => [a.s, a]));
        const title = document.createElement('p');
        title.className = 'sub-h';
        title.textContent = 'Held in ' + monthName(table.month);
        const note = document.createElement('p');
        const rows = document.createElement('ol');
        rows.className = 'players';
        rows.setAttribute('aria-label', title.textContent);
        if (table.own) table.rows.push(table.own);
        for (const row of table.rows) {
            const item = document.createElement('li');
            item.value = row.rank;
            const link = document.createElement('a');
            link.className = 'held-row' + (row.you ? ' is-me' : '');
            if (/^\/profile\/[^/?#]+$/.test(row.profileUrl)) link.href = row.profileUrl;
            const number = document.createElement('strong');
            number.textContent = fmt(row.count);
            number.setAttribute('aria-label', row.count + (row.count === 1 ? ' animal' : ' animals'));
            const name = document.createElement('span');
            name.className = 'pname';
            name.append(playerName(row.username + (row.you ? ' (you)' : ''), row));
            link.append(String(row.rank), name, number, pictures(row, animals));
            item.append(link);
            rows.append(item);
        }
        note.textContent = 'Nobody holds an animal yet this month.';
        note.hidden = Boolean(table.count);
        const total = Number(box.dataset.total) + (list.some(a => a.f) ? Number(box.dataset.extra) : 0);
        const free = stillFree(hub.querySelector('[data-still-free]'), table.taken, total - table.count);
        const play = document.createElement('a');
        play.href = '/extreme-diff';
        play.className = 'btn btn-gold';
        play.textContent = 'Play Extreme Diff';
        box.replaceChildren(title, rows, note, free, play);
        fitNames(rows);
        countHeld('held_list');
    } catch {
        if (!signal.aborted && box.isConnected) box.textContent = 'Could not load the animals. Try again.';
    }
}
function showSide(name) {
    hub.querySelectorAll('[data-side-tab]').forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.sideTab === name)));
    hub.querySelectorAll('[data-side]').forEach((pane) => { pane.hidden = pane.dataset.side !== name; });
    if (name === 'comments') loadComments();
    if (name === 'roblox' && !visited.has(name)) loadRoblox();
    visited.add(name);
}
function loadColumns() {
    if (!board && !hub.querySelector('[data-mid="players"]').hidden) showMid(began(Date.now()) ? 'week' : 'all');
    if (!hub.querySelector('[data-side="comments"]').hidden) loadComments();
}
function selectSection(name) {
    if (matchMedia('(max-width:760px)').matches) window.scrollTo({ top: 0, behavior: 'instant' });
    if (rankingTabs.includes(name)) showHub('players', name);
    else showHub(name);
    const section = name === 'week' && began(Date.now()) ? 'players' : name;
    if (name !== 'stats') history.replaceState(history.state, '', location.pathname + location.search + (section === 'talk' ? '' : '#' + section));
    measure('community_section', { section: name });
}
for (const key of ['hubTab', 'midTab', 'sideTab', 'viewTab']) {
    const selector = '[data-' + key.replace('Tab', '-tab') + ']';
    hub.querySelectorAll(selector).forEach((tab) => tab.addEventListener('click', () => {
        selectSection(tab.dataset[key] === 'arena' ? 'talk' : tab.dataset[key]);
    }));
}
smallScreen.addEventListener('change', () => {
    if (hub.dataset.view === 'stats') return;
    if (!smallScreen.matches) loadColumns();
    else if (hub.dataset.show === 'comments' || hub.dataset.show === 'roblox') showSide(hub.dataset.show);
});

// ---------------------------------------------------------------- arena discussion

mountComments(hub.querySelector('[data-talk-feed]'), {
    chat: true,
    onPost: reply => measure('community_post', { post_type: reply ? 'reply' : 'topic' })
});

function loadComments() {
    mountComments(hub.querySelector('[data-comment-feed]'), {
        feed: true, animals: animalsPromise,
        refresh: hub.querySelector('[data-reload-comments]'), more: hub.querySelector('[data-comments-more]')
    });
}

// Leave both the normal feed and its cursor intact. Only a tap asks for the Japanese list and count.
const japan = hub.querySelector('[data-from-japan]');
japan.addEventListener('click', async () => {
    const pane = hub.querySelector('#japan-comments');
    const open = pane.hidden;
    japan.setAttribute('aria-pressed', String(open));
    japan.classList.toggle('btn-gold', open);
    pane.hidden = !open;
    hub.querySelector('[data-english-comments]').hidden = open;
    hub.querySelector('[data-reload-comments]').hidden = open;
    if (!open) return;
    try {
        const { japanFeed } = await import('./japan-feed.js');
        japanFeed(pane, japan, getJson);
    } catch { toast('Could not load comments. Try again.'); }
});

// A real URL makes threads shareable and usable without selecting feed tabs.
const threadDialog = document.createElement('dialog');
threadDialog.className = 'thread-dialog';
threadDialog.setAttribute('aria-labelledby', 'thread-title');
threadDialog.innerHTML = '<header><h2 id="thread-title">Animal discussion</h2><button type="button" class="btn btn-sm" data-thread-close aria-label="Close discussion">Close</button></header><div data-thread-content></div>';
document.body.append(threadDialog);
threadDialog.querySelector('[data-thread-close]').addEventListener('click', () => threadDialog.close());
threadDialog.addEventListener('close', () => { const url = new URL(location.href); url.searchParams.delete('thread'); url.searchParams.delete('reply'); history.replaceState(null, '', url.pathname + url.search + url.hash); });
function openThread(id) {
    if (!/^[a-f0-9]{24}$/i.test(id || '')) return;
    const content = threadDialog.querySelector('[data-thread-content]');
    content.replaceChildren(); delete content.dataset.mounted;
    threadDialog.querySelector('h2').textContent = 'Animal discussion';
    mountComments(content, { threadId: id, onLoaded: (comment) => { threadDialog.querySelector('h2').textContent = comment.animalName || comment.comparisonKey || 'Animal discussion'; } });
    measure('discussion_open');
    if (!threadDialog.open) threadDialog.showModal();
}
// ---------------------------------------------------------------- fan favorites and players

let rankingsPromise;
function rankings() { return rankingsPromise ||= getJson('/api/rankings?view=community').then((body) => body.data || []); }

async function loadFavorites() {
    const box = hub.querySelector('[data-favs]');
    try {
        const [rows, animals] = await Promise.all([rankings(), animalsPromise]);
        const top = rows
            .map((row) => ({ name: row.animal.name, net: (row.upvotes || 0) - (row.downvotes || 0), up: row.upvotes || 0, down: row.downvotes || 0 }))
            .filter((row) => row.up > 0)
            .sort((a, b) => b.net - a.net || b.up - a.up)
            .slice(0, 10);
        box.innerHTML = top.length ? top.map((row, index) => {
            const animal = animals.get(row.name.toLowerCase());
            return `<li class="fav"><b class="pos">${index + 1}</b>${animal ? `<img src="${animal.i}" alt="" width="52" height="40" loading="lazy">` : ''}<a href="/stats/${animal?.s || ''}">${escapeHtml(row.name)}</a><span class="net" aria-label="${row.up} upvotes, ${row.down} downvotes">▲ ${row.up} <small>▼ ${row.down}</small></span></li>`;
        }).join('') : '<li class="muted small">No votes yet. <a class="link" href="/rankings">Vote on the rankings</a>.</li>';
    } catch {
        box.innerHTML = '<li class="muted small">Votes are unavailable right now.</li>';
    }
}

// Animal records: the same numbers the rankings keep, sorted a few ways.
const RECORDS = [
    ['swords', 'Most compared', (row) => row.comparisonCount, (value) => `${compact(value)}`],
    ['book', 'Most discussed', (row) => row.commentCount, (value) => `${compact(value)}`],
    ['trophy', 'Tournament champions', (row) => row.tournamentsFirst, (value) => `${compact(value)} won`],
    ['target', 'Best win rate', (row) => ((row.totalFights || 0) >= 10 ? row.winRate : null), (value) => `${Math.round(value)}%`],
    ['ascend', 'Rising today', (row) => (row.trend > 0 ? row.trend : null), (value) => `+${value}`, 'up'],
    ['medal', 'Most votes', (row) => row.totalVotes, (value) => `${compact(value)}`],
    ['alert', 'Most disliked', (row) => row.downvotes, (value) => `${compact(value)}`, 'down'],
    ['bolt', 'Top battle rating', (row) => row.battleRating, (value) => `${Math.round(value)}`]
];

async function loadLeaders() {
    const box = hub.querySelector('[data-leaders]');
    try {
        const [rows, animals] = await Promise.all([rankings(), animalsPromise]);
        const boards = RECORDS.map(([icon, label, pick, show, tone = '']) => {
            const top = rows
                .map((row) => ({ name: row.animal?.name, value: Number(pick(row)) }))
                .filter((row) => row.name && Number.isFinite(row.value) && row.value > 0)
                .sort((a, b) => b.value - a.value)
                .slice(0, 5);
            if (!top.length) return '';
            return `<section class="rec"><h4><img src="/images/ui/icons/${icon}.svg" alt="" width="20" height="20">${label}</h4><ol>${top.map((row, index) => {
                const animal = animals.get(row.name.toLowerCase());
                return `<li><span>${index + 1}</span>${animal ? `<img src="${animal.i}" alt="" width="30" height="24" loading="lazy">` : '<span></span>'}<a href="/stats/${animal?.s || ''}">${escapeHtml(row.name)}</a><b class="${tone}">${show(row.value)}</b></li>`;
            }).join('')}</ol></section>`;
        }).join('');
        box.innerHTML = boards || '<p class="empty-state">No records yet. Call some fights and vote on the rankings.</p>';
    } catch {
        box.innerHTML = '<p class="empty-state">Animal records are unavailable right now.</p>';
    }
}

const card = hub.querySelector('[data-own-league]');
const openLeague = card.querySelector('a');
const leagueInfo = card.querySelector('p');
const invite = card.querySelector('[data-league-invite]');
async function showLeague() {
    const user = window.ABS_USER || await visitor;
    let kept;
    try { kept = JSON.parse(localStorage.getItem('abs:leagues')); } catch { /* private browsing */ }
    if (!user && !kept?.codes?.length) return;
    const result = await authApi('league', { method: 'POST', body: { codes: kept?.codes || [], key: kept?.key } });
    const tables = result.body.data?.leagues;
    const table = tables?.find(row => row.code === kept?.open) || tables?.[0];
    if (!table) return;
    const rank = table.rows.find(row => row.id === table.you)?.place?.today;
    card.querySelector('b').textContent = table.name;
    leagueInfo.textContent = rank ? ordinal(rank) + ' today' : 'No score today';
    openLeague.textContent = 'Open';
    openLeague.removeAttribute('aria-label');
    openLeague.classList.remove('btn-gold');
    invite.hidden = false;
    invite.onclick = async () => {
        const text = 'Seven animal fights a day, the same for all of us. Get into “' + table.name + '” and beat me.';
        const url = location.origin + '/league/' + table.code;
        try {
            const native = navigator.share && matchMedia('(pointer: coarse)').matches;
            if (native) await navigator.share({ text, url });
            else await navigator.clipboard.writeText(text + '\n' + url);
            measure('share', { method: native ? 'native' : 'copy', content_type: 'league' });
            if (!native) toast('Copied. Paste it into your group chat.');
        } catch (error) {
            if (error?.name !== 'AbortError') openLeague.click();
        }
    };
}

const playerList = hub.querySelector('[data-players]');
const morePlayers = hub.querySelector('[data-player-more]');
const playerCount = hub.querySelector('[data-player-count]');
const border = hub.querySelector('[data-week-border]');
const emptyWeek = hub.querySelector('[data-week-empty]');
const head = hub.querySelector('[data-xp-head]');
const personal = hub.querySelector('[data-table-place]');
const start = personal.querySelector('[data-table-start]');
const play = personal.querySelector('[data-table-play]');
for (const link of [play, hub.querySelector('[data-rank-play]')]) {
    link.addEventListener('click', () => measure('week_play'));
}
if ('IntersectionObserver' in window) new IntersectionObserver((entries, observer) => {
    // A busy phone hands over "not yet" and "in sight" in one go. Only the newest one counts.
    const entry = entries[entries.length - 1];
    if (!entry.isIntersecting) return;
    observer.disconnect();
    measure('week_play_seen');
}).observe(play);
const mine = (row) => Boolean(window.ABS_USER?.username && row?.profileUrl?.toLowerCase() === '/profile/' + window.ABS_USER.username.toLowerCase());
const leaders = (table, offset) => getJson(`/api/community?action=leaderboard&board=${table.name}&limit=30&offset=${offset}`, table.controller.signal);

const honor = hub.querySelector('[data-week-winner]');
async function showWinner(table, winner, week) {
    if (!winner || week.n < 2 || winner.ends <= Date.now()) return;
    const animals = await loadAnimalIndex();
    if (board !== table) return;
    const foe = animals.find(a => a.s === winner.animal);
    const player = winner.player;
    const photo = foe || animals.find(a => a.n === player?.profileAnimal);
    const line = player ? rankedName(player, person(player, 'table', '').name) + ' won last week with ' + fmt(winner.xp) + ' XP' +
        (!foe ? '.' : winner.picked ? ' and picked the ' + escapeHtml(foe.n) + '.' : '. The ' + escapeHtml(foe.n) + ' is their animal.')
        : winner.picked ? 'Last week’s winner picked this one' : 'The animal of last week’s winner';
    honor.hidden = false;
    honor.innerHTML = '<div class="win-line">' +
        (photo ? '<img class="win-photo" alt="" width="48" height="48" src="' + escapeHtml(photo.i) + '">' : '') +
        '<p>' + line + '</p>' + (foe ? '<a class="btn btn-sm btn-gold" href="/extreme-diff#winner">Fight it</a>' : '') + '</div>';
    if (!winner.mine) return;
    const box = document.createElement('div');
    honor.append(box);
    box.append(hub.querySelector('[data-win-form]').content.cloneNode(true));
    const button = box.querySelector('[data-confirm]');
    const message = box.querySelector('[data-picked]');
    if (foe) message.textContent = 'Everybody fights your ' + foe.n + ' until ' + localEnd(winner.ends).join(', ');
    if (!winner.allowed) { button.remove(); return; }
    const { makePicker } = await import('./extreme-diff-picker.js');
    if (!box.isConnected) return;
    box.querySelector('[data-panic]').remove();
    const input = box.querySelector('[data-input]');
    const roster = animals.filter(a => winner.allowed.includes(a.s));
    let selected;
    const picker = makePicker(box, {
        blocked: () => '', hint: () => 'Pick once. At least 3 animals beat each of these by a hair.',
        look(animal) { selected = animal?.n.toLowerCase() === input.value.trim().toLowerCase() ? animal.s : null; button.disabled = !selected; },
        pick(slug) {
            picker.open('Type an animal', { focus: false });
            input.value = roster.find(a => a.s === slug).n;
            selected = slug;
            button.disabled = false;
        }
    });
    picker.load(roster);
    box.querySelector('[data-pick]').hidden = false;
    picker.open('Type an animal', { focus: false });
    button.onclick = async () => {
        if (!selected || button.disabled) return;
        picker.close();
        button.disabled = input.disabled = true;
        const result = await authApi('week-pick', { method: 'POST', body: { animal: selected, week: week.n - 1 } });
        if (result.ok) {
            sfx.select();
            await showWinner(table, result.body.data, week);
        } else {
            message.textContent = result.body?.error || 'Could not save your pick. Try again.';
            input.disabled = false;
            picker.open('Type an animal', { focus: false });
        }
    };
}

function localEnd(at) {
    const when = new Date(at);
    const day = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(when);
    const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', ...(when.getMinutes() && { minute: '2-digit' }) }).format(when);
    return [day, time];
}

function borderText(at, started) {
    const when = new Date(at);
    const [day, time] = localEnd(at);
    if (started) return `Everybody starts at zero every ${day} at ${time}. Win the week and everybody fights the animal you pick.`;
    return `The first week starts ${when.toDateString() === new Date(Date.now()).toDateString() ? 'today' : day} at ${time}. Everybody starts at zero.`;
}

function openBoard(name) {
    const weekly = name === 'week';
    const now = Date.now();
    const early = weekly && !began(now);
    board?.controller.abort();
    board = { name, offset: 0, players: [], loading: false, controller: new AbortController() };
    personal.hidden = !weekly || early;
    if (!personal.hidden) showPlace(board);
    honor.hidden = true;
    playerList.replaceChildren();
    playerList.parentElement.scrollTop = 0;
    border.hidden = !weekly;
    border.textContent = weekly ? borderText(early ? FIRST : weekEnd(weekOf(now)), !early) : '';
    head.textContent = weekly ? 'This week' : 'All time';
    head.parentElement.hidden = early;
    playerCount.textContent = '';
    emptyWeek.hidden = morePlayers.hidden = true;
    if (!early) loadPlayers();
}

async function drawPlayers(table) {
    const { players, place, guest } = table;
    const you = place?.rows.find((row) => row.you);
    const ahead = place?.rows.find((row) => row.rank === place.place - 1);
    const rows = players.slice();
    const loaded = rows.findIndex(mine);
    if (you && guest && you.rank <= rows.length + 1) {
        rows.splice(you.rank - 1, 0, you);
    } else if (you && loaded < 0 && you.rank > rows.length) {
        if (you.rank > rows.length + 1) rows.push(null);
        if (ahead && ahead.rank > players.length) rows.push(ahead);
        rows.push(you);
    }
    const top = Math.max(1, rows[0]?.rankedXp || 0, you?.rankedXp || 0);
    // Whoever is further down sees the best four and themselves on the first screen. The button opens the rest.
    const at = rows.findIndex((row) => row && (row.you || mine(row)));
    table.folded = table.name === 'all' && !table.open && at > 6; // This week the box on top shows your place.
    if (table.folded) rows.splice(0, rows.length, ...rows.slice(0, 4), null, ...rows.slice(at - 1, at + 2));
    const html = await Promise.all(rows.map(async (row, index) => {
        if (!row) return '<li class="player-gap">•••</li>';
        const own = row.you || mine(row) || (loaded < 0 && !guest && row.rank === you?.rank);
        const before = own && (ahead || rows[index - 1]);
        const missing = before && (place?.missing || before.rankedXp - row.rankedXp + 1);
        const rank = row.rank + (guest && !own && row.rank >= you?.rank ? 1 : 0);
        const level = own && guest ? levelOf(row.rankedXp) : Number(row.level) || 1;
        const drawn = await person(own && guest ? { ...row, place: highest(levelOf(row.rankedXp))?.slug } : row, 'table');
        return `<li class="player${own ? ' is-me' : ''}">
            <b class="pos">${medal(rank, fmt(rank))}</b>${drawn.avatar}
            <span class="pname">${rankedName(row, own ? '<strong>You</strong>' : drawn.name)}${row.title ? `<small class="ptitle">${escapeHtml(row.title)}</small>` : ''}<span class="xpbar"><i style="width:${Math.min(100, 100 * row.rankedXp / top)}%"></i></span></span>
            <span class="lvl" ${badgeAttrs(level, own && guest ? 0 : row.prestige)}>${level}</span>
            <span class="rank-xp">${fmt(row.rankedXp)} XP</span>
            ${missing > 0 ? `<small class="pass">${escapeHtml(passLine(missing, before.username))}</small>` : ''}
            ${own && guest ? `<a class="take" href="/signup?returnTo=%2Fcommunity%23${table.name === 'all' ? 'all' : 'players'}">Take ${ordinal(rank)} place</a>` : ''}
        </li>`;
    }));
    if (board !== table) return;
    playerList.innerHTML = html.join('');
    fitNames(playerList);
    morePlayers.hidden = !table.folded && table.offset === null;
    morePlayers.textContent = table.folded ? 'Show everybody' : 'Load more players';
}

// No personal endpoint for all time. Find the page by XP, then check public profiles within a tie.
async function allTimePlace(table, user, xp) {
    const total = user ? user.lifetimeXp : xp;
    if (!Number.isFinite(total) || table.players.some(mine)) return;
    const level = user?.level || levelOf(total);
    const compare = (row) => row.rankedXp - total;
    const { signal } = table.controller;
    const pages = new Map([[0, { data: table.players.slice(0, 30), nextOffset: table.offset }]]);
    const read = async (page) => {
        if (!pages.has(page)) pages.set(page, await leaders(table, page * 30));
        return pages.get(page);
    };
    let low = 0, high = Infinity, probe = 0;
    while (low < high && !signal.aborted) {
        const page = high === Infinity ? probe : Math.floor((low + high) / 2);
        const { data, nextOffset } = await read(page);
        if (nextOffset == null || !data.length || (user ? compare(data.at(-1)) <= 0 : compare(data.at(-1)) < 0)) high = page;
        else { low = page + 1; probe = Math.max(1, page * 2); }
    }
    for (let page = low; !signal.aborted; page += 1) {
        const { data, nextOffset } = await read(page);
        let index = user ? data.findIndex(mine) : data.findIndex((row) => compare(row) < 0);
        if (user && index < 0) {
            if (nextOffset == null || !data.length || compare(data.at(-1)) !== 0) return;
            continue;
        }
        if (index < 0) index = data.length;
        const ahead = index ? data[index - 1] : page ? (await read(page - 1)).data.at(-1) : null;
        const rank = (ahead?.rank || 0) + 1;
        const own = user ? { ...data[index], you: true } : { you: true, rank, level, rankedXp: xp };
        return { place: own.rank, rows: ahead ? [ahead, own] : [own] };
    }
}

async function showPlace(table) {
    // The six seconds include the download, sign-in check and any pending saves.
    let box;
    start.hidden = true;
    personal.setAttribute('aria-busy', 'true');
    function fallback() {
        clearTimeout(timer);
        box?.hide();
        personal.querySelector('ol').replaceChildren();
        personal.classList.add('empty');
        start.hidden = false;
        personal.setAttribute('aria-busy', 'false');
    }
    const timer = setTimeout(fallback, 6000);
    table.controller.signal.addEventListener('abort', () => {
        clearTimeout(timer);
        box?.hide();
    });
    try {
        // A pending vote contributes XP at signup, but isn't a finished round.
        const quick = !window.ABS_USER && canQuick();
        const round = !window.ABS_USER && onThisDevice(dayNumber(Date.now())).xp > 0;
        personal.classList.toggle('empty', quick && !round);
        personal.classList.toggle('quick', quick && round);
        // visitor is the first answer and stays null after an inline signup.
        const user = window.ABS_USER || await visitor;
        if (board !== table) return;
        start.querySelector('span').hidden = Boolean(user || window.ABS_UNSURE);
        if (!start.hidden) return;
        if (window.ABS_UNSURE || (!user && !round)) return fallback();
        personal.classList.remove('empty');
        personal.classList.toggle('quick', !user && quick);
        const { makeWeek } = await import('./week-place.js');
        if (board !== table || !start.hidden) return;
        box = makeWeek(personal, () => {
            showLeague();
            if (board) openBoard(board.name);
        });
        box.wait();
        const place = await box.show(user);
        if (board !== table || !start.hidden) return;
        if (!place) return fallback();
        clearTimeout(timer);
        personal.setAttribute('aria-busy', 'false');
    } catch {
        if (board === table) fallback();
    }
}

async function personalRows(table) {
    // visitor is the first answer and stays null after an inline signup.
    const user = window.ABS_USER || await visitor;
    await waitingSaved;
    if (board !== table || window.ABS_UNSURE) return;
    const xp = user ? 0 : guestLevel().xp;
    if (!user && !xp) return;
    const place = await allTimePlace(table, user, xp);
    if (board !== table) return;
    table.place = place;
    table.guest = !user;
    await drawPlayers(table);
}

morePlayers.addEventListener('click', () => {
    if (!board.folded) return loadPlayers();
    board.open = true;
    drawPlayers(board);
});
async function loadPlayers() {
    const table = board;
    if (table.loading || table.offset === null) return;
    table.loading = morePlayers.disabled = true;
    playerCount.textContent = 'Loading players…';
    try {
        const weekly = table.name === 'week';
        const body = await leaders(table, table.offset);
        if (board !== table) return;
        if (!Array.isArray(body.data)) throw new Error('No leaderboard');
        if (weekly && body.week) border.textContent = borderText(body.week.began ? body.week.ends : body.week.starts, body.week.began);
        const first = !table.offset;
        if (first && body.winner) showWinner(table, body.winner, body.week).catch(() => {});
        const seen = new Set(table.players.map((row) => row.profileUrl));
        table.players.push(...body.data.filter((row) => !row.profileUrl || !seen.has(row.profileUrl)));
        table.offset = Number.isSafeInteger(body.nextOffset) && body.nextOffset > table.offset ? body.nextOffset : null;
        const shown = table.players.length;
        const early = weekly && body.week?.began === false;
        emptyWeek.hidden = !weekly || early || Boolean(shown);
        head.parentElement.hidden = !shown;
        playerCount.textContent = shown ? `${fmt(shown)} players${table.offset === null ? ' · End of rankings' : ' loaded'}` : weekly ? '' : 'No players yet.';
        const known = window.ABS_USER;
        await drawPlayers(table);
        if (first && !weekly) personalRows(table).catch(() => {});
        // The list can be there before it's known who is looking. Then their own row turns gold a moment later.
        else if (first && !known) scoreVisitor.then((user) => user && board === table && drawPlayers(table)).catch(() => {});
    } catch {
        if (board !== table) return;
        playerCount.textContent = 'Could not load players.';
        morePlayers.hidden = false;
        morePlayers.textContent = 'Try again';
    } finally {
        table.loading = false;
        if (board === table) morePlayers.disabled = false;
    }
}

// ---------------------------------------------------------------- roblox + site numbers

async function loadRoblox() {
    try {
        const { data } = await getJson('/api/community?action=roblox');
        if (!data?.live || !data.game) return;
        hub.querySelector('[data-rbx-status]').textContent = 'Live';
        const stats = hub.querySelector('[data-rbx-stats]');
        stats.querySelector('[data-rs="playing"]').textContent = compact(data.game.playing);
        stats.querySelector('[data-rs="visits"]').textContent = compact(data.game.visits);
        stats.querySelector('[data-rs="favorites"]').textContent = compact(data.game.favorites);
        stats.hidden = false;
        const gameName = /^\s*\[.*\]\s*$/.test(data.game.name || '') ? 'Animal Battle Stats' : data.game.name;
        hub.querySelector('[data-rbx-copy]').textContent = `${gameName} is live on Roblox.`;
        // (The old game's leaderboards are not shown: they stopped with it, and the new game's are not read yet.)
    } catch { /* optional panel */ }
}

async function loadSiteStats() {
    try {
        const { data } = await getJson('/api/community?action=stats');
        for (const node of hub.querySelectorAll('[data-ss]')) node.textContent = compact(data?.[node.dataset.ss]);
        paintOnline(data?.onlineNow);
    } catch { /* optional panel */ }
}

// The "online now" pill beside the view switch, refreshed every half minute.
function paintOnline(count) {
    const pill = hub.querySelector('[data-online-pill]');
    if (!Number.isFinite(Number(count)) || Number(count) < 1) return;
    hub.querySelector('[data-online-count]').textContent = fmt(count);
    pill.hidden = false;
}
setInterval(() => {
    if (document.hidden) return;
    getJson('/api/community?action=presence').then((body) => paintOnline(body.count)).catch(() => {});
}, 30000);

function openLocation() {
    const name = location.hash.slice(1);
    const legacy = location.pathname.split('/')[2];
    const thread = new URLSearchParams(location.search).get('thread');
    if (thread) { showHub('comments'); openThread(thread); return; }
    if (/^(events|live)(?:\/|$)/.test(name) || name === 'stats' || (!name && legacy === 'map')) {
        const mounted = stats;
        showHub('stats');
        mounted?.navigate();
    } else if (rankingTabs.includes(name)) {
        showHub('players', name);
    } else if (['talk', 'players', 'comments', 'roblox'].includes(name)) showHub(name);
    else showHub(legacy === 'feed' ? 'comments' : 'talk');
}
openLocation();
answerEarly(hub.querySelector('.mid > .tabs'));
window.addEventListener('hashchange', openLocation);
loadSiteStats();
