// /vote (pages/vote.astro): deals matchups and animals to vote on. A pick goes to the same APIs as
// the Versus screen's call and the rankings' arrows (scripts/votes.js), so it moves the same fan
// numbers; a guest's picks are kept on the device and cast once they log in. ?m=<a>-vs-<b> opens on a
// shared matchup, ?mode=rank&a=<slug> on a shared animal, and ?ch=<code> plays a friend's challenge.
import { measure } from './analytics.js';
import { loadAnimalIndex, escapeHtml, toast, showReward, visitor } from './site.js';
import { loadVotes, castVote, matchupCrowd, callFight, fanRanking, rememberVote, flushPendingVotes, pendingCount } from './votes.js';
import { sfx } from './sfx.js';
import { mirrorArt } from '../../../lib/challenge.mjs';

const root = document.querySelector('[data-vote-page]');
const $ = (selector) => root.querySelector(selector);
const $$ = (selector) => [...root.querySelectorAll(selector)];
const POOL = JSON.parse(document.getElementById('vote-pool').textContent);
const params = new URLSearchParams(location.search);
const SEEN = 'abs-vote-seen';

let bySlug = new Map();
let byName = new Map();
let votes = new Map();
let user = null;
// Overrated-or-underrated mode: ?mode=rank (shared links) or #rank (links inside the site).
let mode = params.get('mode') === 'rank' || location.hash === '#rank' ? 'rank' : 'fight';
let current = null;
let challenge = null;
let fights = [];
let ranks = [];
let advanceTimer = 0;
let countFrame = 0;
let rankingsReady;
let identity;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const session = { imported: 0, votes: 0, fans: 0, fansSeen: 0, model: 0, modelSeen: 0, picks: [] };

const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const fmt = (value) => Number(value || 0).toLocaleString('en-US');
const pairKey = (a, b) => [a, b].sort().join('|');

function shuffle(list, weight = () => 1) {
    return list
        .map((item) => ({ item, key: Math.random() * weight(item) }))
        .sort((x, y) => x.key - y.key)
        .map(({ item }) => item);
}

function readSeen() {
    try { return new Set(JSON.parse(localStorage.getItem(SEEN) || '[]')); } catch { return new Set(); }
}
function markSeen(key) {
    const seen = [...readSeen().add(key)].slice(-400);
    try { localStorage.setItem(SEEN, JSON.stringify(seen)); } catch { /* not kept */ }
}

// ---------------------------------------------------------------- the decks

function buildFights() {
    const seen = readSeen();
    const fresh = POOL.filter(([a, b]) => bySlug.has(a) && bySlug.has(b) && !seen.has(pairKey(a, b)));
    const classics = shuffle(fresh.filter((pair) => pair[4]));
    const rest = shuffle(fresh.filter((pair) => !pair[4]));
    // Everything seen already: start over rather than run dry.
    const deck = classics.length + rest.length ? [...classics, ...rest] : shuffle(POOL.filter(([a, b]) => bySlug.has(a) && bySlug.has(b)));
    return deck.map(([a, b, stats, odds]) => ({ a, b, stats, odds }));
}

function buildRanks() {
    // Mostly the animals people know (the higher ranks), with the rest mixed in.
    return shuffle([...bySlug.values()], (animal) => 1 + animal.r / 90);
}

// A shared matchup or animal goes to the front of its deck.
function sharedFirst() {
    const m = (params.get('m') || '').toLowerCase().match(/^([a-z0-9-]+?)-vs-([a-z0-9-]+)$/);
    if (m) {
        const found = POOL.find(([a, b]) => (a === m[1] && b === m[2]) || (a === m[2] && b === m[1]));
        if (found) {
            fights = fights.filter((item) => item.a !== found[0] || item.b !== found[1]);
            fights.unshift({ a: found[0], b: found[1], stats: found[2], odds: found[3] });
        }
    }
    const one = bySlug.get((params.get('a') || '').toLowerCase());
    if (one) ranks = [one, ...ranks.filter((animal) => animal !== one)];
}

// ---------------------------------------------------------------- challenges

function encodeChallenge(data) {
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeChallenge(code) {
    try {
        const text = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
        const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(text, (char) => char.charCodeAt(0))));
        const list = (Array.isArray(data.p) ? data.p : [])
            .filter((item) => Array.isArray(item) && bySlug.has(item[0]) && bySlug.has(item[1]) && (item[2] === 0 || item[2] === 1))
            .slice(0, 15);
        if (list.length < 3) return null;
        return { by: String(data.n || '').replace(/[^\w .-]/g, '').slice(0, 24) || 'A friend', list, at: 0, matched: 0 };
    } catch {
        return null;
    }
}

function paintChallengeBar() {
    const bar = $('[data-challenge-bar]');
    bar.hidden = !challenge;
    if (!challenge) return;
    bar.textContent = challenge.at >= challenge.list.length
        ? `${challenge.by}'s challenge: you matched ${challenge.matched} of ${challenge.list.length}.`
        : `${challenge.by}'s challenge · fight ${challenge.at + 1} of ${challenge.list.length} · matched ${challenge.matched}`;
}

// ---------------------------------------------------------------- painting

function paintStats() {
    const kept = pendingCount();
    const lifetime = user?.economy?.lifetime;
    const previous = user ? Math.max((lifetime?.matchup_call || 0) + (lifetime?.vote || 0) + session.imported,
        [...votes.values()].filter((entry) => entry.mine).length) : kept;
    const total = session.votes || previous;
    $('[data-you]').hidden = !total;
    $('[data-total-label]').textContent = session.votes ? 'This visit' : 'Saved votes';
    $('[data-stat-votes]').textContent = fmt(total);
    $('[data-row]').hidden = !session.votes;
    $('[data-row]').textContent = session.votes ? `${fmt(session.votes)} in a row` : '';
    $('[data-stat-fans]').textContent = session.fansSeen ? `${pct(session.fans, session.fansSeen)}%` : '–';
    $('[data-stat-model]').textContent = session.modelSeen ? `${pct(session.model, session.modelSeen)}%` : '–';
    $('[data-challenge]').hidden = session.picks.length < 5;
    const guest = $('[data-guest]');
    guest.hidden = Boolean(user) || !total;
    if (!guest.hidden) {
        guest.querySelector('[data-kept]').textContent = kept ? `${kept} vote${kept === 1 ? '' : 's'} saved on this device. ` : 'Guest votes are not counted yet. ';
    }
}

function paintFans() {
    const ranking = fanRanking(votes);
    const row = (entry) => {
        const animal = byName.get(entry.name);
        if (!animal) return '';
        return `<li><a href="/stats/${animal.s}"><img src="${escapeHtml(animal.i)}" alt="" width="34" height="26" loading="lazy" /><span>${escapeHtml(animal.n)}</span><em aria-label="${entry.up} upvotes, ${entry.down} downvotes">▲ ${entry.up} · ▼ ${entry.down}</em></a></li>`;
    };
    const up = ranking.filter((entry) => entry.net > 0).slice(0, 5);
    const down = ranking.filter((entry) => entry.net < 0).reverse().slice(0, 5);
    $('[data-fans-up]').innerHTML = up.map(row).join('') || '<li class="small muted">No votes yet</li>';
    $('[data-fans-down]').innerHTML = down.map(row).join('') || '<li class="small muted">No votes yet</li>';
    $('[data-fans]').hidden = !up.length && !down.length;
}

function setResult(html) {
    $('[data-result]').innerHTML = html;
}

function preload(item) {
    for (const slug of item ? [item.a, item.b] : []) {
        const animal = bySlug.get(slug);
        if (animal) new Image().src = animal.m;
    }
}

function showFight(item) {
    current = { kind: 'fight', ...item };
    root.dataset.state = 'pick';
    for (const [side, slug] of [['a', item.a], ['b', item.b]]) {
        const animal = bySlug.get(slug);
        const card = $(`[data-side="${side}"]`);
        card.classList.remove('is-picked');
        card.setAttribute('aria-label', animal.n);
        const art = card.querySelector('[data-art]');
        art.src = animal.m;
        art.classList.toggle('mirror', mirrorArt(slug, side));
        const tier = card.querySelector('[data-tier]');
        tier.className = `tier-badge sm tier-${animal.tier.toLowerCase()}`;
        tier.textContent = animal.tier;
        card.querySelector('[data-name]').textContent = animal.n;
        card.querySelector('[data-meta]').textContent = `#${animal.r} · PWR ${animal.p}`;
        card.querySelector('[data-pct]').hidden = true;
        card.querySelector('[data-crown]').hidden = true;
    }
    $('[data-q]').textContent = 'Who would win?';
    $('[data-more]').href = `/compare/${item.a}-vs-${item.b}`;
    $('[data-more]').textContent = 'Full matchup';
    paintChallengeBar();
    preload(fights[0]);
}

function showRank(animal) {
    current = { kind: 'rank', animal };
    root.dataset.state = 'pick';
    $('[data-card-link]').href = `/stats/${animal.s}`;
    const art = $('[data-one-art]');
    art.src = animal.m;
    art.alt = animal.n;
    const tier = $('[data-one-tier]');
    tier.className = `tier-badge tier-${animal.tier.toLowerCase()}`;
    tier.textContent = animal.tier;
    $('[data-one-rank]').textContent = `#${animal.r}`;
    $('[data-one-name]').textContent = animal.n;
    $('[data-one-meta]').textContent = `${animal.tier} tier · PWR ${animal.p} · ${animal.cls}`;
    $('[data-q]').textContent = `Is the ${animal.n} overrated or underrated at #${animal.r}?`;
    $('[data-more]').href = `/stats/${animal.s}`;
    $('[data-more]').textContent = 'Its stats';
    for (const button of $$('[data-rank]')) {
        button.classList.remove('is-picked');
        button.setAttribute('aria-label', `${animal.n}: ${button.querySelector('.vt-answer').textContent}`);
        button.querySelector('[data-pct]').hidden = true;
    }
    paintChallengeBar();
    if (ranks[0]) new Image().src = ranks[0].m;
}

function next() {
    if (root.dataset.state === 'busy' || !bySlug.size) return;
    clearTimeout(advanceTimer);
    cancelAnimationFrame(countFrame);
    const restore = document.activeElement?.matches('[data-share], [data-more]');
    setResult('');
    if (current && !reduced.matches) {
        $(mode === 'fight' ? '[data-pair]' : '[data-one]').animate?.(
            [{ transform: 'translateX(12%)', opacity: .35 }, { transform: 'none', opacity: 1 }],
            { duration: 230, easing: 'ease-out' }
        );
    }
    if (mode === 'fight') {
        if (challenge && challenge.at < challenge.list.length) {
            const [a, b] = challenge.list[challenge.at];
            const pooled = POOL.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
            showFight({ a, b, stats: pooled ? (pooled[0] === a ? pooled[2] : 1 - pooled[2]) : null, odds: pooled ? pooled[3] : null });
        } else {
            if (!fights.length) fights = buildFights();
            showFight(fights.shift());
        }
    } else {
        if (!ranks.length) ranks = buildRanks();
        showRank(ranks.shift());
    }
    if (restore) $(mode === 'fight' ? '[data-side]' : '[data-rank]').focus({ preventScroll: true });
}

// ---------------------------------------------------------------- voting

function beginVote(button) {
    root.dataset.state = 'busy';
    $('[data-round]').setAttribute('aria-busy', 'true');
    button.classList.add('is-picked');
    setResult('');
    sfx.select();
}

function voteFailed(message) {
    root.dataset.state = 'pick';
    $('[data-round]').removeAttribute('aria-busy');
    $$('.is-picked').forEach((button) => button.classList.remove('is-picked'));
    $('[data-result]').textContent = `${message} Your vote was not saved. Try again.`;
}

function rewardFor(result, from) {
    if (result.reward?.awarded) showReward(result.reward, from, { fly: !reduced.matches });
    if (!result.card) return;
    const image = new Image(72, 101);
    image.alt = '';
    image.src = `/images/cards/${result.card.slug}-thumb.webp`;
    const start = from.getBoundingClientRect();
    const target = document.querySelector('[data-player-chip]')?.getBoundingClientRect();
    image.className = 'vt-prize';
    image.style.left = `${start.left + start.width / 2 - 36}px`;
    image.style.top = `${start.top + start.height / 2 - 50}px`;
    document.body.append(image);
    if (!reduced.matches && target) {
        const x = target.left + target.width / 2 - start.left - start.width / 2;
        const y = target.top + target.height / 2 - start.top - start.height / 2;
        image.animate?.([
            { transform: 'scale(.5) rotate(-12deg)' }, { transform: 'scale(1.1)', offset: .22 },
            { transform: 'none', offset: .62 }, { transform: `translate(${x}px, ${y}px) scale(.15)`, opacity: 0 }
        ], { duration: 1300, fill: 'forwards' });
    }
    setTimeout(() => image.remove(), 1300);
    toast(`You got the ${result.card.name} card! See it in your collection.`);
}

function showSplit(first, second, picked, note, extra = '') {
    const buttons = $$(current.kind === 'fight' ? '[data-side]' : '[data-rank]');
    const total = first + second;
    let line = 'Fan votes unavailable.';
    if (total > 0) {
        const left = pct(first, total);
        const shares = [left, 100 - left];
        const mine = shares[buttons.indexOf(picked)];
        const boxes = buttons.map((button) => button.querySelector('[data-pct]'));
        const start = performance.now();
        const draw = (now) => {
            const progress = reduced.matches ? 1 : Math.min(1, Math.max(0, now - start) / 500);
            boxes.forEach((box, index) => {
                const value = Math.round(shares[index] * (1 - (1 - progress) ** 3));
                box.querySelector('[data-pct-n]').textContent = `${value}%`;
                box.querySelector('[data-pct-bar]').style.setProperty('--p', `${value}%`);
                box.hidden = false;
            });
            if (progress < 1) countFrame = requestAnimationFrame(draw);
        };
        draw(start);
        line = total === 1 ? 'You’re the first to vote.' : mine < 50
            ? `Only <b>${mine}%</b> picked your side.` : `You and <b>${mine}%</b> of fans agree.`;
        const summary = buttons.map((button, i) => `${escapeHtml(button.getAttribute('aria-label'))} ${shares[i]}%`).join(', ');
        line = `${note || line}<span class="visually-hidden"> ${summary}.</span>`;
    }
    root.dataset.state = 'result';
    $('[data-round]').removeAttribute('aria-busy');
    $('[data-card-link]').removeAttribute('href');
    buttons.forEach((button) => button.setAttribute('aria-label', `${button.getAttribute('aria-label')}. Next vote`));
    setResult(line + extra);
    paintStats();
    paintChallengeBar();
    clearTimeout(advanceTimer);
    advanceTimer = setTimeout(next, 5000);
}

async function pickFight(side) {
    if (root.dataset.state !== 'pick' || current?.kind !== 'fight') return;
    const a = bySlug.get(current.a);
    const b = bySlug.get(current.b);
    const picked = side === 'a' ? a : b;
    const card = $(`[data-side="${side}"]`);
    beginVote(card);
    await identity;

    let crowd = null;
    let note = '';
    let counted = false;
    if (user) {
        const result = await callFight(a.n, b.n, picked.n);
        if (result.success) {
            crowd = result.data;
            counted = !result.duplicate;
            if (result.duplicate) note = 'Your first vote already counts.';
            rewardFor(result, card);
        } else if (result.needsLogin) {
            user = null;
        } else if (result.error) {
            voteFailed(result.error);
            return;
        }
    }
    if (!user) rememberVote({ kind: 'fight', a: a.n, b: b.n, pick: picked.n });
    crowd ||= await matchupCrowd(a.n, b.n);

    // The fans' split, with this vote in it (a guest's is shown, not sent).
    let votesA = crowd?.animal1Votes || 0;
    let votesB = crowd?.animal2Votes || 0;
    if (crowd && !counted && !note) { if (side === 'a') votesA += 1; else votesB += 1; }
    const statsSide = current.stats === 0 ? 'a' : current.stats === 1 ? 'b' : null;
    if (statsSide) $(`[data-side="${statsSide}"] [data-crown]`).hidden = false;

    if (!note) {
        session.votes += 1;
        session.picks.push([current.a, current.b, side === 'a' ? 0 : 1]);
        recordFans(side === 'a' ? votesA : votesB, side === 'a' ? votesB : votesA);
        if (statsSide) {
            session.modelSeen += 1;
            if (statsSide === side) session.model += 1;
        }
    }
    if (challenge && challenge.at < challenge.list.length) {
        if (challenge.list[challenge.at][2] === (side === 'a' ? 0 : 1)) challenge.matched += 1;
        challenge.at += 1;
    }
    markSeen(pairKey(current.a, current.b));

    let done = '';
    if (challenge && challenge.at === challenge.list.length && !challenge.shown) {
        challenge.shown = true;
        done = `<br><b>Challenge done: you matched ${escapeHtml(challenge.by)} on ${challenge.matched} of ${challenge.list.length}.</b> Send your own from Your votes.`;
        sfx.win();
    }
    showSplit(votesA, votesB, card, note, done);
}

// Compare against everyone else, excluding the player's own vote.
function recordFans(mine, other) {
    if (mine + other <= 1) return;
    session.fansSeen += 1;
    if (mine - 1 > other) session.fans += 1;
}

async function pickRank(type) {
    if (root.dataset.state !== 'pick' || current?.kind !== 'rank') return;
    const animal = current.animal;
    const button = $(`[data-rank="${type}"]`);
    beginVote(button);
    await identity;
    await rankingsReady;
    let entry = votes.get(animal.n) || { up: 0, down: 0, mine: null };
    let note = '';
    let counted = false;
    if (user && entry.id) {
        if (entry.mine === type) {
            note = ` You already said ${type === 'up' ? 'underrated' : 'overrated'} today.`;
        } else {
            const result = await castVote(entry.id, animal.n, type, entry).catch(() => ({ error: 'No connection.' }));
            if (result.entry) {
                entry = result.entry;
                votes.set(animal.n, entry);
                counted = true;
                rewardFor(result, button);
            } else if (result.needsLogin) {
                user = null;
            } else if (result.error) {
                voteFailed(result.error);
                return;
            }
        }
    } else if (user) {
        voteFailed('The animal rankings could not load. Refresh the page.');
        return;
    }
    if (!user) rememberVote({ kind: 'rank', name: animal.n, type });
    let up = entry.up || 0;
    let down = entry.down || 0;
    if (!counted && !note && votes.has(animal.n)) { if (type === 'up') up += 1; else down += 1; }
    if (!note) {
        session.votes += 1;
        recordFans(type === 'up' ? up : down, type === 'up' ? down : up);
    }
    showSplit(up, down, button, note);
    paintFans();
}

// ---------------------------------------------------------------- sharing

async function share({ title, text, url }, kind) {
    try {
        if (navigator.share) {
            await navigator.share({ title, text, url });
            measure('share', { method: 'native', content_type: kind });
            return;
        }
    } catch (error) {
        if (error?.name === 'AbortError') return;
    }
    try {
        await navigator.clipboard.writeText(`${text} ${url}`);
        toast('Link copied. Paste it anywhere.');
        measure('share', { method: 'copy', content_type: kind });
    } catch {
        toast(url);
    }
}

function shareCurrent() {
    if (!current) return;
    if (current.kind === 'fight') {
        const a = bySlug.get(current.a);
        const b = bySlug.get(current.b);
        const mine = $('.vt-pick.is-picked [data-name]')?.textContent;
        share({
            title: `${a.n} vs ${b.n}: who would win?`,
            text: `Who would win, ${a.n} or ${b.n}?${mine ? ` I picked the ${mine}.` : ''} Vote:`,
            url: `${location.origin}/vote?m=${current.a}-vs-${current.b}`
        }, 'fight');
    } else {
        const animal = current.animal;
        share({ title: `Is the ${animal.n} overrated?`, text: `Is the ${animal.n} overrated or underrated at #${animal.r}? Vote:`, url: `${location.origin}/vote?mode=rank&a=${animal.s}` }, 'rank');
    }
}

function makeChallenge() {
    const picks = session.picks.slice(-10);
    if (picks.length < 3) return;
    const name = user?.displayName || user?.username || '';
    share({
        title: 'Animal Battle Stats challenge',
        text: `I picked the winners of ${picks.length} animal fights${name ? ` (${name})` : ''}. Can you match my picks?`,
        url: `${location.origin}/vote?ch=${encodeChallenge({ n: name, p: picks })}`
    }, 'challenge');
}

// ---------------------------------------------------------------- wiring

function setMode(value) {
    if (root.dataset.state === 'busy' || !bySlug.size) return;
    mode = value;
    root.dataset.mode = mode;
    $$('[data-mode-btn]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.modeBtn === mode)));
    $('[data-one]').hidden = mode !== 'rank';
    const query = new URLSearchParams(location.search);
    query.delete('mode');
    query.delete('m');
    query.delete('a');
    history.replaceState(null, '', `${location.pathname}${query.toString() ? `?${query}` : ''}${mode === 'rank' ? '#rank' : ''}`);
    next();
}

$$('[data-mode-btn]').forEach((button) => button.addEventListener('click', () => {
    if (button.dataset.modeBtn === mode) return;
    sfx.tab();
    setMode(button.dataset.modeBtn);
}));
// Handle each click once, even when a guest rank result is ready on the same turn.
$('.vt-stage').addEventListener('click', (event) => {
    const target = event.target;
    if (target.closest('.vt-head, .vt-guest, [data-more], [data-share], [data-skip]')) return;
    if (root.dataset.state === 'result') {
        event.preventDefault();
        sfx.tick();
        next();
        return;
    }
    const button = target.closest('[data-side], [data-rank]');
    if (!button) return;
    if (button.dataset.side) pickFight(button.dataset.side);
    else pickRank(button.dataset.rank);
});
$('[data-skip]').addEventListener('click', () => { if (root.dataset.state === 'busy') return; if (current?.kind === 'fight') markSeen(pairKey(current.a, current.b)); next(); });
$('[data-share]').addEventListener('click', shareCurrent);
$('[data-make-challenge]').addEventListener('click', makeChallenge);
document.addEventListener('keydown', (event) => {
    if (event.target.closest('input, textarea, select') || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.repeat) {
        if (event.target.closest('[data-side], [data-rank]') && event.key === 'Enter') event.preventDefault();
        return;
    }
    if (event.target.closest('a, button') && (event.key === 'Enter' || event.key === ' ')) return;
    if (root.dataset.state === 'result' && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); next(); return; }
    if (mode === 'fight' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) pickFight(event.key === 'ArrowLeft' ? 'a' : 'b');
    if (mode === 'rank' && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) { event.preventDefault(); pickRank(event.key === 'ArrowUp' ? 'up' : 'down'); }
});

function whoIsPlaying() {
    if (window.ABS_AUTH === 'user') return Promise.resolve(window.ABS_USER || null);
    if (window.ABS_AUTH === 'guest') return Promise.resolve(null);
    return new Promise((resolve) => {
        document.addEventListener('abs:user', () => resolve(window.ABS_USER || null), { once: true });
        document.addEventListener('abs:guest', () => resolve(null), { once: true });
        setTimeout(() => resolve(window.ABS_USER || null), 4000);
    });
}

// Somebody is logged in: the votes they made as a guest count now.
async function countKept() {
    const counted = await flushPendingVotes(votes);
    if (!counted) return;
    session.imported += counted;
    toast(`${counted} vote${counted === 1 ? '' : 's'} you made before logging in now count.`);
    paintFans();
}

async function start() {
    const list = await loadAnimalIndex();
    if (!list.length) {
        setResult('The animals could not load. Check your connection and refresh.');
        return;
    }
    bySlug = new Map(list.map((animal) => [animal.s, animal]));
    byName = new Map(list.map((animal) => [animal.n, animal]));
    fights = buildFights();
    ranks = buildRanks();
    sharedFirst();
    if (params.get('ch')) {
        challenge = decodeChallenge(params.get('ch'));
        if (challenge) mode = 'fight';
        else toast('That challenge link is broken, so here are new fights.');
    }
    setMode(mode);
    paintStats();
    identity = whoIsPlaying().then((player) => { user = player; });
    rankingsReady = loadVotes().then((data) => { votes = data; }).catch(() => {});
    await identity;
    await rankingsReady;
    paintFans();
    if (user) await countKept();
    // The session check can take longer than this page waits for it. From then on the votes are the player's.
    else visitor.then(async (player) => {
        if (!player) return;
        user = player;
        votes = await loadVotes().catch(() => votes);
        await countKept();
        paintStats();
    });
    paintStats();
}

start();
