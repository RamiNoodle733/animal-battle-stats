// Community hub. Arena view: discussion, fan favorites, animal records, the
// comment feed, the player leaderboard, the Roblox game panel and site numbers.
// World stats view (community-stats.js): who is online, the visitor globe and
// the site's activity in depth. All user text is escaped.
import { draft, loadAnimalIndex, escapeHtml, loginHere, toast, showReward, wayIn } from './site.js';
import { measure } from './analytics.js';
import { sfx } from './sfx.js';
import { mountStats } from './community-stats.js';
import { mountComments } from './comments.js';
import { playerLink } from './player-link.js';

const hub = document.querySelector('[data-hub]');
const animalsPromise = loadAnimalIndex().then((list) => new Map(list.map((animal) => [animal.n.toLowerCase(), animal])));

function headers(json = false) {
    const result = { Accept: 'application/json' };
    if (json) result['Content-Type'] = 'application/json';
    if (window.ABS_TOKEN) result.Authorization = `Bearer ${window.ABS_TOKEN}`;
    return result;
}

async function getJson(url) {
    const response = await fetch(url, { credentials: 'same-origin', headers: headers() });
    if (!response.ok) throw new Error(`${response.status}`);
    return response.json();
}

function ago(value) {
    const seconds = Math.max(1, Math.round((Date.now() - new Date(value).getTime()) / 1000));
    const steps = [[31536000, 'y'], [2592000, 'mo'], [86400, 'd'], [3600, 'h'], [60, 'm']];
    for (const [size, label] of steps) if (seconds >= size) return `${Math.floor(seconds / size)}${label} ago`;
    return 'just now';
}

function compact(value) {
    return Number(value || 0).toLocaleString('en-US', { notation: value >= 100000 ? 'compact' : 'standard', maximumFractionDigits: 1 });
}

const fmt = (value) => Number(value || 0).toLocaleString('en-US');

async function avatar(name) {
    const animals = await animalsPromise;
    const animal = name ? animals.get(String(name).toLowerCase()) : null;
    return animal ? `<img class="av" src="${animal.i}" alt="" width="36" height="36" loading="lazy">` : '<span class="av av-blank"></span>';
}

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
        stats ||= mountStats(statsRoot, { avatar });
        stats.start();
    } else stats?.stop();
    if (remember) history.replaceState(history.state, '', name === 'stats' ? `${location.pathname}#stats` : location.pathname);
}
function showHub(name) {
    hub.dataset.show = name;
    hub.querySelectorAll('[data-hub-tab]').forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.hubTab === name)));
    if (name === 'stats') { showView('stats', { remember: !/^#(events|live)(?:\/|$)/.test(location.hash) }); return; }
    if (hub.dataset.view !== 'arena') showView('arena');
    if (name === 'players') showMid('players');
    if (name === 'comments' || name === 'roblox') showSide(name);
    if (!smallScreen.matches) loadColumns();
}
const smallScreen = matchMedia('(max-width: 1100px)');
let playersStarted = false;
const visited = new Set();
function showMid(name) {
    hub.querySelectorAll('[data-mid-tab]').forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.midTab === name)));
    hub.querySelectorAll('[data-mid]').forEach((pane) => { pane.hidden = pane.dataset.mid !== name; });
    if (name === 'players' && !playersStarted) loadPlayers();
    if (!visited.has(name) && name === 'trending') loadFavorites();
    if (!visited.has(name) && name === 'leaders') loadLeaders();
    visited.add(name);
}
function showSide(name) {
    hub.querySelectorAll('[data-side-tab]').forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.sideTab === name)));
    hub.querySelectorAll('[data-side]').forEach((pane) => { pane.hidden = pane.dataset.side !== name; });
    if (name === 'comments') loadComments();
    if (name === 'roblox' && !visited.has(name)) loadRoblox();
    visited.add(name);
}
function loadColumns() {
    if (!playersStarted && !hub.querySelector('[data-mid="players"]').hidden) loadPlayers();
    if (!hub.querySelector('[data-side="comments"]').hidden) loadComments();
}
function selectSection(name) {
    if (matchMedia('(max-width:760px)').matches) window.scrollTo({ top: 0, behavior: 'instant' });
    if (name === 'trending' || name === 'leaders') { showHub('players'); showMid(name); }
    else showHub(name);
    if (name !== 'stats') history.replaceState(history.state, '', location.pathname + location.search + (name === 'talk' ? '' : '#' + name));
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

const talkFeed = hub.querySelector('[data-talk-feed]');
const composer = hub.querySelector('[data-composer]');
const textarea = hub.querySelector('[data-msg]');
let replyTo = null;
let postingTalk = false;
let talkLoad = 0;
const cancelTalk = hub.querySelector('[data-talk-cancel]');
function resetTalkReply() { replyTo = null; cancelTalk.hidden = true; textarea.placeholder = 'Who wins, and what changes your pick?'; }
cancelTalk.addEventListener('click', resetTalkReply);
const unnamed = composer.querySelector('[data-talk-anonymous]');
function replyIn(id, name) {
    replyTo = id;
    cancelTalk.hidden = false;
    textarea.placeholder = `Reply to ${name}…`;
}
const before = draft('talk');
if (before.kept) {
    textarea.value ||= before.kept.text;
    unnamed.checked = before.kept.anonymous;
    if (before.kept.replyTo) replyIn(before.kept.replyTo, before.kept.to);
}

async function messageHtml(message, depth = 0) {
    const replies = await Promise.all((message.replies || []).map((reply) => messageHtml(reply, depth + 1)));
    return `<article class="msg${depth ? ' reply' : ''}" data-id="${escapeHtml(message._id)}">
        <header>${playerLink(message.isAnonymous ? null : message.profileUrl, message.isAnonymous ? 'Anonymous' : message.authorUsername, await avatar(message.isAnonymous ? null : message.profileAnimal))}<time>${ago(message.createdAt)}</time></header>
        <p>${escapeHtml(message.content)}</p>
        <footer>
            <button type="button" class="vote up${message.userVote === 'up' ? ' on' : ''}" data-vote="up" aria-label="Upvote" aria-pressed="${message.userVote === 'up'}">▲</button>
            <span class="score">${Number(message.score) || 0}</span>
            <button type="button" class="vote down${message.userVote === 'down' ? ' on' : ''}" data-vote="down" aria-label="Downvote" aria-pressed="${message.userVote === 'down'}">▼</button>
            ${depth === 0 ? '<button type="button" class="link-btn" data-reply>Reply</button>' : ''}
            ${message.canDelete === true ? '<button type="button" class="link-btn" data-talk-delete>Delete</button>' : ''}
        </footer>
        ${replies.join('')}
    </article>`;
}

async function loadTalk() {
    const request = ++talkLoad;
    try {
        const body = await getJson('/api/chat?limit=40');
        const items = await Promise.all((body.data || []).map((message) => messageHtml(message)));
        if (request !== talkLoad) return;
        talkFeed.innerHTML = items.length ? items.join('') : '<p class="empty-state">No posts yet. Start the first debate.</p>';
    } catch {
        if (request !== talkLoad) return;
        talkFeed.innerHTML = '<p class="empty-state">The arena is quiet right now. Try again in a moment.</p>';
    }
}

composer.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (postingTalk) return;
    if (!window.ABS_USER) {
        const text = textarea.value.trim();
        const kept = before.keep({ text, anonymous: unnamed.checked, replyTo, to: textarea.placeholder.replace(/^Reply to |…$/g, '') });
        if (text && !kept) return toast(`${wayIn()} to post. Copy your words first, this browser can’t keep them.`);
        toast(`${wayIn()} to post${text ? '. Your words will be here' : ''}`);
        setTimeout(() => { location.href = loginHere(); }, 800);
        return;
    }
    const content = textarea.value.trim();
    if (!content) return;
    postingTalk = true; composer.querySelector('[data-post]').disabled = true;
    const response = await fetch('/api/chat', { method: 'POST', credentials: 'same-origin', headers: headers(true), body: JSON.stringify({ content, ...(replyTo ? { parentId: replyTo } : {}), isAnonymous: unnamed.checked }) }).catch(() => null);
    const body = await response?.json().catch(() => ({}));
    postingTalk = false; composer.querySelector('[data-post]').disabled = false;
    if (!response?.ok || !body?.success) { sfx.error(); toast(body?.error || 'Could not post. Try again.'); return; }
    sfx.coin();
    measure('community_post', { post_type: replyTo ? 'reply' : 'topic' });
    if (body.reward) showReward(body.reward, composer.querySelector('[data-post]'));
    textarea.value = '';
    resetTalkReply();
    loadTalk();
});

talkFeed.addEventListener('click', async (event) => {
    const post = event.target.closest('.msg');
    if (!post) return;
    const deleteButton = event.target.closest('[data-talk-delete]');
    if (deleteButton) {
        if (!confirm('Delete this post? Any replies to it will also be deleted.')) return;
        const id = post.dataset.id;
        deleteButton.disabled = true;
        const response = await fetch(`/api/chat?messageId=${encodeURIComponent(id)}`, {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: headers()
        }).catch(() => null);
        const body = await response?.json().catch(() => ({}));
        if (!response?.ok || !body?.success) {
            deleteButton.disabled = false;
            sfx.error();
            toast(body?.error || 'Could not delete. Try again.');
            return;
        }
        if (replyTo === id) resetTalkReply();
        post.remove();
        toast('Post deleted');
        loadTalk();
        return;
    }
    if (event.target.closest('[data-reply]')) {
        replyIn(post.dataset.id, post.querySelector('b').textContent);
        textarea.focus();
        return;
    }
    const vote = event.target.closest('[data-vote]');
    if (!vote) return;
    if (!window.ABS_USER) { toast('Log in to vote'); return; }
    const footer = vote.parentElement;
    if (footer.getAttribute('aria-busy') === 'true') return;
    footer.setAttribute('aria-busy', 'true');
    footer.querySelectorAll('[data-vote]').forEach((button) => { button.disabled = true; });
    const voteType = vote.classList.contains('on') ? 'clear' : vote.dataset.vote;
    const response = await fetch('/api/chat', { method: 'PATCH', credentials: 'same-origin', headers: headers(true), body: JSON.stringify({ messageId: post.dataset.id, voteType }) }).catch(() => null);
    const body = await response?.json().catch(() => ({}));
    footer.removeAttribute('aria-busy');
    footer.querySelectorAll('[data-vote]').forEach((button) => { button.disabled = false; });
    if (!response?.ok || !body?.success) { sfx.error(); toast(body?.error || 'Could not vote. Try again.'); return; }
    sfx.tick();
    footer.querySelector('.score').textContent = body.data.score;
    footer.querySelectorAll('[data-vote]').forEach((button) => {
        const selected = body.data.userVote === button.dataset.vote;
        button.classList.toggle('on', selected);
        button.setAttribute('aria-pressed', String(selected));
    });
});

// ---------------------------------------------------------------- animal comments feed

const refreshComments = hub.querySelector('[data-reload-comments]');
refreshComments.addEventListener('click', () => {
    commentsLoaded = false;
    commentsSkip = 0;
    loadComments();
});
let commentsLoaded = false;
let commentsSkip = 0;
const COMMENTS_PAGE = 20;
async function loadComments(more = false) {
    if (refreshComments.disabled || (commentsLoaded && !more)) return;
    refreshComments.disabled = true;
    commentsLoaded = true;
    const box = hub.querySelector('[data-comment-feed]');
    const moreButton = hub.querySelector('[data-comments-more]');
    moreButton.disabled = true;
    try {
        const [body, animals] = await Promise.all([getJson(`/api/chat?feed=true&limit=${COMMENTS_PAGE}&skip=${commentsSkip}`), animalsPromise]);
        const items = await Promise.all((body.data || []).map(async (comment) => {
            const animal = comment.animalName ? animals.get(comment.animalName.toLowerCase()) : null;
            const tag = animal ? `<a class="chip chip-cyan" href="/stats/${animal.s}"><img src="${animal.i}" alt="" width="16" height="16">${escapeHtml(animal.n)}</a>` : comment.comparisonKey ? `<span class="chip">${escapeHtml(comment.comparisonKey.replace(/[-_]+/g, ' '))}</span>` : '';
            return `<article class="msg"><header>${playerLink(comment.isAnonymous ? null : comment.profileUrl, comment.isAnonymous ? 'Anonymous' : comment.authorUsername, await avatar(comment.isAnonymous ? null : comment.profileAnimal))}<time>${ago(comment.createdAt)}</time>${tag}</header><a class="thread-link" href="/community?thread=${encodeURIComponent(comment._id)}"><p>${escapeHtml(comment.content)}</p><span class="chip chip-cyan">Open thread · ${Number(comment.replyCount) || 0} ${Number(comment.replyCount) === 1 ? 'reply' : 'replies'}</span></a></article>`;
        }));
        if (!more) box.innerHTML = items.length ? items.join('') : '<p class="empty-state">No comments yet.</p>';
        else box.insertAdjacentHTML('beforeend', items.join(''));
        commentsSkip += items.length;
        moreButton.hidden = !body.hasMore;
        moreButton.textContent = body.total ? `Load more (${fmt(Math.max(0, body.total - commentsSkip))} left)` : 'Load more';
    } catch {
        commentsLoaded = false;
        if (!more) box.innerHTML = '<p class="empty-state">Comments are unavailable right now.</p>';
    }
    refreshComments.disabled = false;
    moreButton.disabled = false;
}
hub.querySelector('[data-comments-more]').addEventListener('click', () => loadComments(true));

// A real URL makes threads shareable and usable without selecting feed tabs.
const threadDialog = document.createElement('dialog');
threadDialog.className = 'thread-dialog';
threadDialog.setAttribute('aria-labelledby', 'thread-title');
threadDialog.innerHTML = '<header><h2 id="thread-title">Animal discussion</h2><button type="button" class="btn btn-sm" data-thread-close aria-label="Close discussion">Close</button></header><div data-thread-content></div>';
document.body.append(threadDialog);
threadDialog.querySelector('[data-thread-close]').addEventListener('click', () => threadDialog.close());
threadDialog.addEventListener('close', () => { const url = new URL(location.href); url.searchParams.delete('thread'); history.replaceState(null, '', url.pathname + url.search + url.hash); });
function openThread(id) {
    if (!/^[a-f0-9]{24}$/i.test(id || '')) return;
    const content = threadDialog.querySelector('[data-thread-content]');
    content.replaceChildren(); delete content.dataset.mounted;
    threadDialog.querySelector('h2').textContent = 'Animal discussion';
    mountComments(content, { threadId: id, onLoaded: (comment) => { threadDialog.querySelector('h2').textContent = comment.animalName || comment.comparisonKey || 'Animal discussion'; } });
    measure('discussion_open');
    if (!threadDialog.open) threadDialog.showModal();
}
hub.querySelector('[data-comment-feed]').addEventListener('click', (event) => {
    const link = event.target.closest('.thread-link');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.replaceState(null, '', link.href);
    openThread(new URL(link.href).searchParams.get('thread'));
});

// ---------------------------------------------------------------- fan favorites and players

let rankingsPromise;
function rankings() { return rankingsPromise ||= getJson('/api/rankings').then((body) => body.data || []); }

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

const playerList = hub.querySelector('[data-players]');
const morePlayers = hub.querySelector('[data-player-more]');
const playerCount = hub.querySelector('[data-player-count]');
const seenPlayers = new Set();
let nextPlayer = 0;
let loadingPlayers = false;
const playerObserver = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) loadPlayers();
}, { rootMargin: '180px' }) : null;
morePlayers.addEventListener('click', loadPlayers);
async function loadPlayers() {
    if (loadingPlayers || nextPlayer === null) return;
    playersStarted = loadingPlayers = true;
    playerObserver?.disconnect();
    morePlayers.disabled = true;
    playerCount.textContent = 'Loading players…';
    try {
        const body = await getJson(`/api/community?action=leaderboard&limit=30&offset=${nextPlayer}`);
        if (!Array.isArray(body.data)) throw new Error('No leaderboard');
        // A player can change rank between requests. Keep the first row we saw.
        const players = body.data.filter((p) => !p.profileUrl || !seenPlayers.has(p.profileUrl));
        const rows = await Promise.all(players.map(async (player) => `<li class="player">
            <b class="pos">${player.rank}</b>${await avatar(player.profileAnimal)}
            <span class="pname">${playerLink(player.profileUrl, player.username)}${player.title ? `<small class="ptitle">${escapeHtml(player.title)}</small>` : ''}<span class="xpbar"><i style="width:${Math.min(100, Number(player.xpProgress) || 0)}%"></i></span></span>
            <span class="lvl" title="Level">${Number(player.level) || 1}</span>
            <span class="bp"><img src="/images/ui/icons/coin.svg" alt="" width="18" height="18">${compact(player.battlePoints)}</span>
        </li>`));
        players.forEach((p) => { if (p.profileUrl) seenPlayers.add(p.profileUrl); });
        playerList.insertAdjacentHTML('beforeend', rows.join(''));
        highlightPlayer();
        nextPlayer = Number.isSafeInteger(body.nextOffset) && body.nextOffset > nextPlayer ? body.nextOffset : null;
        const shown = playerList.childElementCount;
        playerCount.textContent = shown ? `${fmt(shown)} players${nextPlayer === null ? ' · End of rankings' : ' loaded'}` : 'No players yet.';
        morePlayers.hidden = nextPlayer === null;
        morePlayers.textContent = 'Load more players';
        if (nextPlayer !== null) playerObserver?.observe(morePlayers);
    } catch {
        playerCount.textContent = 'Could not load players.';
        morePlayers.textContent = 'Try again';
    } finally {
        loadingPlayers = false;
        morePlayers.disabled = false;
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

function highlightPlayer() {
    const name = window.ABS_USER?.username?.toLowerCase();
    if (!name) return;
    for (const row of playerList.children) {
        row.classList.toggle('is-me', row.querySelector('.player-link')?.getAttribute('href')?.toLowerCase() === '/profile/' + name);
    }
}
function signedIn() {
    hub.querySelector('[data-composer-note]').textContent = `Posting as ${window.ABS_USER.displayName || window.ABS_USER.username}. Be kind.`;
    highlightPlayer();
    loadTalk();
}
if (window.ABS_USER) signedIn();
else {
    document.addEventListener('abs:user', signedIn);
    loadTalk();
}
function openLocation() {
    const name = location.hash.slice(1);
    const legacy = location.pathname.split('/')[2];
    const thread = new URLSearchParams(location.search).get('thread');
    if (thread) { showHub('comments'); openThread(thread); return; }
    if (/^(events|live)(?:\/|$)/.test(name) || name === 'stats' || (!name && legacy === 'map')) {
        const mounted = stats;
        showHub('stats');
        mounted?.navigate();
    } else if (['trending', 'leaders'].includes(name)) {
        showHub('players'); showMid(name);
    } else if (['talk', 'players', 'comments', 'roblox'].includes(name)) showHub(name);
    else showHub(legacy === 'feed' ? 'comments' : 'talk');
}
openLocation();
window.addEventListener('hashchange', openLocation);
loadSiteStats();
