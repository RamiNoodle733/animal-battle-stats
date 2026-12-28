// Tournament: draw a bracket, pick the winner of every fight, crown a champion.
// Signed-in players play ranked: the server draws the roster and records each
// pick (battle ratings, daily reward). Everyone else plays a local bracket.
import engine from '../../../js/battle-engine.js';
import { toModel } from './fighter.js';
import { loadAnimalIndex, escapeHtml, toast, artVars, loginHere, showReward, wayIn } from './site.js';
import { sfx, shake } from './sfx.js';
import { loadVotes, castVote } from './votes.js';
import { answerFirst } from './answer-first.js';

const model = engine || globalThis.ABSBattleEngine;
const root = document.querySelector('[data-tourney]');
const $ = (selector) => root.querySelector(selector);
const $$ = (selector) => [...root.querySelectorAll(selector)];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = (value) => (Number.isInteger(Number(value)) ? String(Number(value)) : Number(value).toFixed(1));
const SIZES = [8, 16, 32, 64];
const DUEL = [['attack', 'atk'], ['defense', 'def'], ['agility', 'agi'], ['stamina', 'sta'], ['intelligence', 'int'], ['special', 'spl']];
const pay = JSON.parse(root.querySelector('[data-keep]').dataset.pay); // what a pick is worth: { coins, xp, cap }, `cap` of them a day

const store = {
    get(key, fallback) {
        try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    },
    set(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
    }
};

const saved = store.get('abs:t-setup', {});
const state = {
    size: SIZES.includes(saved.size) ? saved.size : 16,
    type: typeof saved.type === 'string' ? saved.type : 'all',
    byName: new Map(),
    ratings: new Map(),
    entrants: [],
    winners: [],
    history: [],
    round: 1,
    rounds: 0,
    index: 0,
    submissionId: null,
    rankedBroken: false,
    votes: 0,
    busy: false,
    sim: false,
    done: false,
    startedAt: 0,
    token: 0,
    chain: Promise.resolve(),
    // Guess the crowd: fan votes stay hidden until the pick, then the pick is
    // scored against the majority. crowd holds the current fight's votes.
    guessMode: saved.guess === true,
    crowd: null,
    guesses: { correct: 0, total: 0, streak: 0, best: 0 },
    withCrowd: { agree: 0, total: 0 },
    voteMap: null
};
const sides = { a: $('[data-side="a"]'), b: $('[data-side="b"]') };
const startButton = $('[data-start]');
const quitButton = $('[data-quit]');
const indexReady = loadAnimalIndex().then((list) => {
    state.byName = new Map(list.map((animal) => [animal.n, animal]));
    return list;
});

function headers(json = false) {
    const result = { 'X-Clock': String(new Date().getTimezoneOffset()), Accept: 'application/json' };
    if (json) result['Content-Type'] = 'application/json';
    if (window.ABS_TOKEN) result.Authorization = `Bearer ${window.ABS_TOKEN}`;
    return result;
}
const post = (url, body, extra = {}) => fetch(url, { method: 'POST', credentials: 'same-origin', headers: headers(true), body: JSON.stringify(body), ...extra });

function matchup(a, b) {
    return model.compare(toModel(a), toModel(b));
}

function roundName(round, rounds) {
    const left = rounds - round;
    if (left === 0) return 'Final';
    if (left === 1) return 'Semifinals';
    if (left === 2) return 'Quarterfinals';
    return `Round of ${2 ** (left + 1)}`;
}
function roundShort(round, rounds) {
    const left = rounds - round;
    return ['Final', 'Semis', 'Quarters'][left] || `R${2 ** (left + 1)}`;
}

function shuffle(list) {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function showStage(name) {
    root.dataset.stage = name;
    $$('[data-pane]').forEach((pane) => { pane.hidden = pane.dataset.pane !== name; });
}

function setBusy(busy) {
    state.busy = busy;
    root.toggleAttribute('data-busy', busy);
}

// ---------------------------------------------------------------- setup

function divisionCount(type) {
    return Number($(`[data-type="${type}"]`)?.dataset.count) || 0;
}

function paintSetup() {
    const pool = divisionCount(state.type);
    if (pool < state.size) state.size = [...SIZES].reverse().find((size) => size <= pool) || 8;
    $$('[data-size]').forEach((button) => {
        const size = Number(button.dataset.size);
        button.disabled = size > pool;
        button.setAttribute('aria-pressed', String(size === state.size));
    });
    $$('[data-type]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.type === state.type)));
    $('[data-guess-toggle]').setAttribute('aria-checked', String(state.guessMode));
}

function paintMode() {
    const user = window.ABS_USER;
    const mode = $('[data-mode]');
    mode.classList.toggle('ranked', Boolean(user));
    mode.querySelector('img').src = `/images/ui/icons/${user ? 'medal' : 'lock'}.svg`;
    $('[data-mode-text]').innerHTML = user
        ? `<b>Ranked</b> Playing as ${escapeHtml(user.displayName || user.username)}. The first ${pay.cap} picks a day pay ${pay.coins} BP and ${pay.xp} XP each. Your first finished bracket each local day updates battle ratings and pays on top.`
        : `<b>Casual</b> The first ${pay.cap} picks a day are worth ${pay.coins} BP, ${pay.xp} XP and the animal’s card each. <a class="link" href="${loginHere('/tournament')}">${wayIn()}</a> to keep them and to play ranked.`;
}

async function paintRecent() {
    const champions = store.get('abs:t-champs', []);
    if (!champions.length) return;
    await indexReady;
    const chips = champions.map((entry) => {
        const animal = state.byName.get(entry.n);
        if (!animal) return '';
        return `<a class="t-champ-chip" href="/stats/${animal.s}"><img src="${animal.i}" alt="" width="28" height="24" loading="lazy">${escapeHtml(animal.n)} <small>${Number(entry.size) || ''}</small></a>`;
    }).join('');
    if (!chips) return;
    $('[data-recent-list]').innerHTML = chips;
    $('[data-recent]').hidden = false;
}

async function loadRatings() {
    const list = $('[data-ratings]');
    try {
        const response = await fetch('/api/battles', { headers: { 'X-Clock': String(new Date().getTimezoneOffset()), Accept: 'application/json' } });
        if (!response.ok) throw new Error(String(response.status));
        const body = await response.json();
        const entries = Object.entries(body.data || {});
        state.ratings = new Map(entries);
        await indexReady;
        const top = entries
            .filter(([name, stats]) => stats.tournamentBattles > 0 && state.byName.has(name))
            .sort((x, y) => y[1].battleRating - x[1].battleRating)
            .slice(0, 20);
        list.innerHTML = top.length ? top.map(([name, stats], index) => {
            const animal = state.byName.get(name);
            return `<li class="t-rate"><b class="pos">${index + 1}</b><img src="${animal.i}" alt="" width="44" height="34" loading="lazy"><a href="/stats/${animal.s}">${escapeHtml(name)}</a><span class="rec" title="Ranked wins and losses">${stats.tournamentWins}-${stats.tournamentBattles - stats.tournamentWins}</span><span class="elo" title="Battle rating">${stats.battleRating}</span></li>`;
        }).join('') : '<li class="muted small">No ranked brackets yet. Be the first to crown a champion.</li>';
    } catch {
        list.innerHTML = '<li class="muted small">Battle ratings are unavailable right now.</li>';
    }
}

// ---------------------------------------------------------------- fights

function current() {
    return [state.entrants[state.index * 2], state.entrants[state.index * 2 + 1]];
}

function fighterHtml(animal, side) {
    const tier = animal.tier.toLowerCase();
    const rating = state.ratings.get(animal.n);
    const record = rating?.tournamentBattles ? `<span class="chip" title="Ranked wins and losses">${rating.tournamentWins}-${rating.tournamentBattles - rating.tournamentWins}</span>` : '';
    return `<button type="button" class="t-card card tier-${tier} bio-${animal.b}" data-pick="${side}" aria-label="${escapeHtml(animal.n)} wins">
            <span class="card-inner">
                <span class="card-power"><b>${fmt(animal.p)}</b><small>PWR</small></span>
                <span class="tier-badge tier-${tier}">${animal.tier}</span>
                <span class="card-art"><img src="${animal.m}" alt="" style="${artVars(animal)}" decoding="async"></span>
                <span class="card-plate"><span class="card-name">${escapeHtml(animal.n)}</span><span class="card-meta">${escapeHtml(animal.cls)} · #${animal.r}</span></span>
                <span class="card-glare"></span>
                <span class="t-stamp" aria-hidden="true">K.O.</span>
            </span>
        </button>
        <div class="t-tags">
            <span class="chip chip-gold" title="Battle rating">Elo ${rating?.battleRating ?? 1000}</span>
            ${record}
            ${voteChips(animal)}
            <a class="chip chip-cyan" href="/stats/${animal.s}" target="_blank" rel="noopener">Stats ↗</a>
        </div>
        <button type="button" class="btn ${side === 'a' ? 'btn-cyan' : 'btn-hot'} t-pick-btn" data-pick="${side}"><kbd>${side === 'a' ? '←' : '→'}</kbd>Winner</button>`;
}

// Up/down votes on the animal itself (the rankings vote, XP once a day each).
function voteChips(animal) {
    const entry = state.voteMap?.get(animal.n);
    if (!entry) return '';
    return `<button type="button" class="chip t-vote up${entry.mine === 'up' ? ' on' : ''}" data-vote="up" data-animal="${escapeHtml(animal.n)}" title="Upvote ${escapeHtml(animal.n)}">▲ ${entry.up}</button>
            <button type="button" class="chip t-vote down${entry.mine === 'down' ? ' on' : ''}" data-vote="down" data-animal="${escapeHtml(animal.n)}" title="Downvote ${escapeHtml(animal.n)}">▼ ${entry.down}</button>`;
}

async function voteAnimal(button) {
    const name = button.dataset.animal;
    const entry = state.voteMap?.get(name);
    if (!entry) return;
    const result = await castVote(entry.id, name, button.dataset.vote, entry);
    if (result.needsLogin) { toast('Log in to vote on animals'); return; }
    if (result.error) { sfx.error(); toast(result.error); return; }
    state.voteMap.set(name, result.entry);
    if (result.reward?.awarded) showReward(result.reward, button);
    else sfx.tick();
    const tags = button.parentElement;
    const animal = state.byName.get(name);
    if (animal && tags) {
        tags.querySelectorAll('.t-vote').forEach((node) => node.remove());
        tags.querySelector('.chip-cyan')?.insertAdjacentHTML('beforebegin', voteChips(animal));
    }
}

function paintCrowd() {
    const box = $('[data-crowd]');
    box.dataset.state = 'hidden';
    box.classList.remove('flash-good', 'flash-bad');
    for (const node of [$('[data-crowd-a]'), $('[data-crowd-b]')]) {
        node.style.setProperty('--p', '50%');
        node.textContent = '?%';
    }
    $('[data-crowd-label]').textContent = state.guessMode ? 'Who did most fans pick?' : 'Fan vote';
    $('[data-crowd-total]').textContent = 'Loading…';
    const result = $('[data-crowd-result]');
    result.className = 't-crowd-result';
    result.textContent = state.guessMode ? 'Pick who you think the crowd chose.' : 'Revealed after your pick.';
}

function paintFight() {
    const [a, b] = current();
    const token = ++state.token;
    for (const [side, animal] of [['a', a], ['b', b]]) {
        sides[side].innerHTML = fighterHtml(animal, side);
        sides[side].className = `t-side side-${side}${reduced ? '' : ` in-${side === 'a' ? 'l' : 'r'}`}`;
    }
    const oddsA = model.percent(matchup(a, b).margin);
    const oa = $('[data-chance-a]');
    const ob = $('[data-chance-b]');
    oa.style.setProperty('--p', `${Math.min(88, Math.max(12, oddsA))}%`);
    ob.style.setProperty('--p', `${Math.min(88, Math.max(12, 100 - oddsA))}%`);
    oa.textContent = `${oddsA}%`;
    ob.textContent = `${100 - oddsA}%`;
    for (const [key, short] of DUEL) {
        const row = $(`[data-stat="${key}"]`);
        const va = Number(a[short]) || 0;
        const vb = Number(b[short]) || 0;
        row.querySelector('[data-va]').textContent = fmt(va);
        row.querySelector('[data-vb]').textContent = fmt(vb);
        row.querySelector('[data-va]').classList.toggle('lead', va > vb);
        row.querySelector('[data-vb]').classList.toggle('lead', vb > va);
        row.querySelector('[data-ba]').style.setProperty('--v', va);
        row.querySelector('[data-bb]').style.setProperty('--v', vb);
    }
    $('[data-round]').textContent = roundName(state.round, state.rounds);
    $('[data-fight-label]').textContent = `Fight ${state.index + 1} of ${state.entrants.length / 2}`;
    $('[data-progress]').style.width = `${(state.history.length / (2 ** state.rounds - 1)) * 100}%`;
    state.crowd = null;
    paintCrowd();
    if (!state.sim) loadFans(a, b, token);
    else $('[data-crowd-total]').textContent = 'Simulating';
    // Warm the next pair's art.
    const next = [state.entrants[state.index * 2 + 2], state.entrants[state.index * 2 + 3]].filter(Boolean);
    for (const animal of next) new Image().src = animal.m;
}

async function loadFans(a, b, token) {
    try {
        const params = new URLSearchParams({ action: 'matchup_votes', animal1: a.n, animal2: b.n });
        const response = await fetch(`/api/battles?${params}`, { headers: { 'X-Clock': String(new Date().getTimezoneOffset()), Accept: 'application/json' } });
        const body = await response.json();
        if (token !== state.token) return;
        const aVotes = Number(body.data?.animal1Votes) || 0;
        const bVotes = Number(body.data?.animal2Votes) || 0;
        state.crowd = { token, aVotes, bVotes, total: aVotes + bVotes };
        $('[data-crowd-total]').textContent = state.crowd.total ? `${state.crowd.total} ${state.crowd.total === 1 ? 'vote' : 'votes'}` : 'No votes yet';
    } catch {
        if (token === state.token) $('[data-crowd-total]').textContent = 'Unavailable';
    }
}

// Reveals the fan vote with this pick added, and scores the guess.
function revealCrowd(side, a, b) {
    const crowd = state.crowd && state.crowd.token === state.token ? state.crowd : null;
    const box = $('[data-crowd]');
    const result = $('[data-crowd-result]');
    if (!crowd) {
        result.textContent = 'Fan vote unavailable for this fight.';
        return;
    }
    const aVotes = crowd.aVotes + (side === 'a' ? 1 : 0);
    const bVotes = crowd.bVotes + (side === 'b' ? 1 : 0);
    const total = aVotes + bVotes;
    const pa = Math.round((aVotes / total) * 100);
    box.dataset.state = 'shown';
    $('[data-crowd-a]').style.setProperty('--p', `${Math.min(88, Math.max(12, pa))}%`);
    $('[data-crowd-b]').style.setProperty('--p', `${Math.min(88, Math.max(12, 100 - pa))}%`);
    $('[data-crowd-a]').textContent = `${pa}%`;
    $('[data-crowd-b]').textContent = `${100 - pa}%`;
    $('[data-crowd-total]').textContent = `${total} ${total === 1 ? 'vote' : 'votes'}`;

    // The majority is judged on the votes cast before this pick.
    if (!crowd.total) {
        result.className = 't-crowd-result';
        result.textContent = 'First vote on this matchup!';
        return;
    }
    if (crowd.aVotes === crowd.bVotes) {
        result.className = 't-crowd-result';
        result.textContent = 'The crowd is split 50/50.';
        return;
    }
    const majority = crowd.aVotes > crowd.bVotes ? 'a' : 'b';
    const favorite = majority === 'a' ? a : b;
    const agree = side === majority;
    state.withCrowd.total += 1;
    if (agree) state.withCrowd.agree += 1;
    if (state.guessMode) {
        state.guesses.total += 1;
        if (agree) {
            state.guesses.correct += 1;
            state.guesses.streak += 1;
            state.guesses.best = Math.max(state.guesses.best, state.guesses.streak);
            sfx.coin();
        } else {
            state.guesses.streak = 0;
            setTimeout(() => sfx.error(), 160);
        }
        paintStreak(true);
    }
    result.className = `t-crowd-result ${agree ? 'good' : 'bad'}`;
    if (agree) {
        result.textContent = state.guessMode && state.guesses.streak > 1 ? `Right! ${state.guesses.streak} in a row` : `With the crowd: most fans picked ${favorite.n}`;
    } else {
        result.textContent = `Most fans picked ${favorite.n}`;
    }
    box.classList.remove('flash-good', 'flash-bad');
    void box.offsetWidth;
    box.classList.add(agree ? 'flash-good' : 'flash-bad');
}

function paintStreak(bump = false) {
    const chip = $('[data-streak]');
    chip.hidden = !state.guessMode;
    chip.querySelector('b').textContent = state.guesses.streak;
    if (bump) {
        chip.classList.remove('bump');
        void chip.offsetWidth;
        chip.classList.add('bump');
    }
}

function announce(html, ms) {
    const box = $('[data-announcer]');
    box.innerHTML = `<span class="big">${html}</span>`;
    return wait(reduced ? 500 : ms).then(() => { box.innerHTML = ''; });
}

// Ranked picks are recorded strictly in order; a failure drops the bracket
// to casual rather than blocking play.
function record(match, matchIndex, sideOf) {
    if (!state.submissionId) return;
    const submissionId = state.submissionId;
    const token = state.token;
    state.chain = state.chain.then(async () => {
        if (state.rankedBroken || submissionId !== state.submissionId) return;
        const response = await post('/api/battles', { submissionId, matchIndex, ...match }).catch(() => null);
        if (response?.ok) {
            const body = await response.json().catch(() => ({}));
            const data = body?.data;
            // Float each animal's battle rating change over its card while the fight is on screen.
            if (data && token === state.token && root.dataset.stage === 'fight') {
                for (const [entry, side] of [[data.winner, sideOf.winner], [data.loser, sideOf.loser]]) {
                    const change = Number(entry?.change) || 0;
                    const card = sides[side]?.querySelector('.t-card');
                    if (!card || !change) continue;
                    card.insertAdjacentHTML('beforeend', `<span class="t-elo ${change > 0 ? 'plus' : 'minus'}">${change > 0 ? '+' : ''}${change}</span>`);
                }
            }
            return;
        }
        const body = await response?.json().catch(() => ({}));
        state.rankedBroken = true;
        paintModeChip();
        toast(`Ranked recording stopped${body?.error ? `: ${body.error}` : ''}. Finishing as casual.`);
    });
}

// Every pick is a call like one on Versus and pays the same, right or wrong. A guest's picks wait on this device for an account.
const keepBox = $('[data-keep]');
let keep = null; // a guest's picks (keep-picks.js)
const keeping = () => (keep ||= import('./keep-picks.js').then(({ makeKeep }) => makeKeep({
    box: keepBox,
    onOffer(open) { keepBox.hidden = !open; $('[data-reward]').hidden = open; }
})).catch(() => { keep = null; }));

async function vote(a, b, winner, side) {
    if (state.votes >= pay.cap || model.outcome(matchup(a, b).probability) === 'draw') return; // a dead even fight has nothing to call
    state.votes += 1;
    const { sim } = state;
    const spot = sides[side].getBoundingClientRect();
    const middle = { left: spot.left, width: spot.width, top: spot.top + spot.height * 0.4, height: 0 };
    if (window.ABS_USER) {
        const { reward } = await post('/api/battles?action=matchup_votes', { animal1: a.n, animal2: b.n, votedFor: winner.n }).then((response) => response.json()).catch(() => ({}));
        if (reward?.awarded && reward.coins) showReward(reward, middle, { quiet: sim });
        return;
    }
    const kept = await keeping();
    if (kept?.add(a.n, b.n, winner.n) && kept.coins() && !sim) kept.pill(middle);
    paintModeChip(kept?.coins());
}

function paintModeChip(waiting = 0) {
    const chip = $('[data-mode-chip]');
    const ranked = Boolean(state.submissionId) && !state.rankedBroken;
    chip.textContent = ranked ? 'Ranked' : waiting ? `${waiting.toLocaleString('en-US')} BP waiting` : 'Casual';
    chip.classList.toggle('ranked', ranked);
}

async function start() {
    if (state.busy) return;
    setBusy(true);
    startButton.disabled = true;
    const list = await indexReady;
    const pool = state.type === 'all' ? list : list.filter((animal) => animal.t === state.type);
    let roster = null;
    Object.assign(state, {
        submissionId: null,
        rankedBroken: false,
        votes: 0,
        chain: Promise.resolve(),
        guesses: { correct: 0, total: 0, streak: 0, best: 0 },
        withCrowd: { agree: 0, total: 0 }
    });
    if (window.ABS_USER) {
        try {
            const response = await post('/api/battles?action=tournament_start', { bracketSize: state.size, type: state.type });
            const body = await response.json().catch(() => ({}));
            if (!response.ok || !body.submissionId || !Array.isArray(body.participants)) throw new Error(body.error || 'The ranked bracket could not be created');
            const mapped = body.participants.map((name) => state.byName.get(name));
            if (mapped.some((animal) => !animal)) throw new Error('This ranked bracket has an animal this page does not know yet');
            roster = mapped;
            state.submissionId = body.submissionId;
        } catch (error) {
            toast(`${error.message}. Playing casual instead.`);
        }
    }
    if (!roster) {
        if (pool.length < state.size) {
            toast('Not enough animals in this division for that bracket.');
            setBusy(false);
            startButton.disabled = false;
            return;
        }
        roster = shuffle(pool).slice(0, state.size);
    }
    Object.assign(state, { entrants: roster, winners: [], history: [], round: 1, rounds: Math.log2(roster.length), index: 0, done: false, startedAt: Date.now() });
    store.set('abs:t-setup', { size: state.size, type: state.type, guess: state.guessMode });
    paintModeChip();
    paintStreak();
    showStage('fight');
    startButton.disabled = false;
    sfx.go();
    await announce(`${roundName(1, state.rounds)}<small>${state.size} animals</small>`, 1000);
    paintFight();
    setBusy(false);
}

async function pick(side) {
    if (state.busy || state.done || root.dataset.stage !== 'fight') return;
    setBusy(true);
    const [a, b] = current();
    const winner = side === 'a' ? a : b;
    const loser = side === 'a' ? b : a;
    const { probability: pA, margin } = matchup(a, b);
    const match = { round: state.round, winner: winner.n, loser: loser.n };
    state.history.push({ ...match, p: side === 'a' ? pA : 1 - pA, percent: model.percent(side === 'a' ? margin : -margin) });
    record(match, state.history.length - 1, { winner: side, loser: side === 'a' ? 'b' : 'a' });
    vote(a, b, winner, side);
    state.winners.push(winner);
    if (!state.sim) revealCrowd(side, a, b);

    sides[side].classList.add('won');
    sides[side === 'a' ? 'b' : 'a'].classList.add('lost');
    sfx.impact();
    setTimeout(() => sfx.ko(), 140);
    if (!state.sim) shake(root, 0.8);
    $('[data-progress]').style.width = `${(state.history.length / (2 ** state.rounds - 1)) * 100}%`;
    // Hold long enough to read the fan vote reveal (longer when a guess was scored).
    await wait(state.sim ? 320 : reduced ? 500 : (state.guessMode ? 1500 : 1150));
    if (root.dataset.stage !== 'fight') {
        setBusy(false);
        return;
    }

    state.index += 1;
    if (state.index * 2 >= state.entrants.length) {
        if (state.winners.length === 1) {
            await finish();
            setBusy(false);
            return;
        }
        Object.assign(state, { entrants: state.winners, winners: [], index: 0, round: state.round + 1 });
        sfx.go();
        await announce(roundName(state.round, state.rounds), state.sim ? 700 : 1000);
    } else if (!state.sim) {
        sfx.whoosh();
    }
    paintFight();
    setBusy(false);
}

function statsPick() {
    if (state.busy || root.dataset.stage !== 'fight') return;
    const [a, b] = current();
    pick(matchup(a, b).probability >= 0.5 ? 'a' : 'b');
}

async function simRound() {
    if (state.busy || root.dataset.stage !== 'fight') return;
    state.sim = true;
    const round = state.round;
    for (let guard = 0; guard < 64 && !state.done && state.round === round && root.dataset.stage === 'fight'; guard += 1) {
        const [a, b] = current();
        await pick(matchup(a, b).probability >= 0.5 ? 'a' : 'b');
    }
    state.sim = false;
    if (!state.done && root.dataset.stage === 'fight') {
        const [a, b] = current();
        paintCrowd();
        loadFans(a, b, state.token);
    }
}

function quitRanked() {
    if (!state.submissionId || state.done || state.rankedBroken) return;
    const body = JSON.stringify({ submissionId: state.submissionId });
    state.submissionId = null;
    fetch('/api/battles?action=tournament_quit', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: headers(true), body }).catch(() => {});
}

// ---------------------------------------------------------------- results

function podiumCard(animal, crown = false) {
    const tier = animal.tier.toLowerCase();
    return `<a class="card tier-${tier} bio-${animal.b}" href="/stats/${animal.s}">
        ${crown ? '<img class="pod-crown" src="/images/ui/icons/crown.svg" alt="" width="76" height="76">' : ''}
        <span class="card-inner">
            <span class="card-power"><b>${fmt(animal.p)}</b><small>PWR</small></span>
            <span class="tier-badge tier-${tier}">${animal.tier}</span>
            <span class="card-art"><img src="${animal.m}" alt="" style="${artVars(animal)}" decoding="async"></span>
            <span class="card-plate"><span class="card-name">${escapeHtml(animal.n)}</span></span>
            <span class="card-glare"></span>
        </span></a>`;
}

function confetti() {
    if (reduced) return;
    const box = $('[data-confetti]');
    const colors = ['#ffd54a', '#f6b400', '#ffffff', '#d5d9e0', '#fff1b0', '#c98a00'];
    box.innerHTML = Array.from({ length: 70 }, (_, i) => `<i style="--x:${(Math.random() * 100).toFixed(1)}%;--dx:${Math.round(Math.random() * 160 - 80)}px;--d:${(Math.random() * 0.9).toFixed(2)}s;--t:${(2.2 + Math.random() * 1.8).toFixed(2)}s;--r:${Math.round(Math.random() * 900 - 450)}deg;--c:${colors[i % colors.length]}"></i>`).join('');
    setTimeout(() => { box.innerHTML = ''; }, 5200);
}

async function complete() {
    // Snapshot first: "Run it back" may start a new bracket while this waits.
    const { submissionId } = state;
    const history = state.history.map(({ round, winner, loser }) => ({ round, winner, loser }));
    const chain = state.chain;
    if (!submissionId) return null;
    await chain;
    if (state.rankedBroken && state.submissionId === submissionId) return null;
    const payload = {
        submissionId,
        bracketSize: history.length + 1,
        totalMatches: history.length,
        champion: history[history.length - 1].winner,
        matchHistory: history
    };
    const response = await post('/api/battles?action=tournament_complete', payload).catch(() => null);
    const body = await response?.json().catch(() => ({}));
    return { ok: Boolean(response?.ok && body?.success), body: body || {} };
}

async function paintReward(result) {
    const box = $('[data-reward]');
    box.hidden = false;
    if (!result && !window.ABS_USER) {
        const kept = await keeping();
        box.innerHTML = kept?.line() || `Casual bracket. <a class="link" href="${loginHere('/tournament')}">${wayIn()}</a> to play ranked, move the battle ratings and earn XP.`;
        kept?.offer();
        return;
    }
    if (!result) {
        box.textContent = 'Casual bracket: this one was not recorded.';
        return;
    }
    if (!result.ok) {
        box.textContent = `This ranked bracket could not be recorded${result.body.error ? `: ${result.body.error}` : ''}.`;
        return;
    }
    const reward = result.body.reward;
    if (result.body.duplicate) box.textContent = result.body.message || 'This ranked bracket was already recorded.';
    else if (reward?.awarded) box.innerHTML = `Ranked result recorded. <b>+${reward.coins} BattlePoints</b> · <b>+${reward.xp} XP</b>${reward.leveledUp ? ' · <b>Level up!</b>' : ''}`;
    else box.textContent = 'Ranked result recorded. Today’s tournament reward was already claimed.';
    if (reward?.awarded) showReward(reward, box);
    if (result.body.card) box.insertAdjacentHTML('beforeend', ` · <a href="/collection">You won the <b>${escapeHtml(result.body.card.name)}</b> card</a>`);
}

async function finish() {
    state.done = true;
    const champion = state.winners[0];
    const final = state.history[state.history.length - 1];
    const runnerUp = state.byName.get(final.loser);
    const semis = state.history.filter((match) => match.round === state.rounds - 1).map((match) => state.byName.get(match.loser)).filter(Boolean);
    const champions = store.get('abs:t-champs', []).filter((entry) => entry && entry.n);
    champions.unshift({ n: champion.n, size: state.size, at: Date.now() });
    store.set('abs:t-champs', champions.slice(0, 6));

    await announce(`${escapeHtml(champion.n)}<small>Champion</small>`, 1300);
    showStage('done');
    $('[data-podium]').innerHTML = `
        <div class="pod pod-2"><div class="pod-art">${runnerUp ? podiumCard(runnerUp) : ''}</div><div class="pod-step"><b>2</b><span>Runner-up</span></div></div>
        <div class="pod pod-1"><div class="pod-art">${podiumCard(champion, true)}</div><div class="pod-step"><b>1</b><span>Champion</span></div></div>
        <div class="pod pod-3"><div class="pod-art">${semis.map((animal) => podiumCard(animal)).join('')}</div><div class="pod-step"><b>3</b><span>Semifinalists</span></div></div>`;

    const fights = state.history.length;
    const upsets = state.history.filter((match) => match.p < 0.5);
    const agree = Math.round(((fights - upsets.length) / fights) * 100);
    const seconds = Math.round((Date.now() - state.startedAt) / 1000);
    const division = $(`[data-type="${state.type}"]`)?.firstChild?.textContent.trim() || 'All animals';
    $('[data-champ]').textContent = champion.n;
    $('[data-recap-meta]').textContent = `${state.size} animals · ${division}`;
    $('[data-nums]').innerHTML = [
        [fights, 'Fights'],
        [upsets.length, 'Upsets'],
        [`${agree}%`, 'With the stats'],
        [`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`, 'Time']
    ].map(([value, label]) => `<div><b>${value}</b><span>${label}</span></div>`).join('');
    const biggest = [...upsets].sort((x, y) => x.p - y.p)[0];
    $('[data-upset]').textContent = biggest
        ? `Biggest upset: ${biggest.winner} beat ${biggest.loser} with ${biggest.percent}% win chance on the stats.`
        : 'No upsets: every pick went with the stats favorite.';
    const crowdSum = $('[data-crowd-sum]');
    if (state.guessMode && state.guesses.total) {
        const best = Math.max(state.guesses.best, Number(store.get('abs:t-best-streak', 0)) || 0);
        store.set('abs:t-best-streak', best);
        crowdSum.textContent = `Guess the crowd: ${state.guesses.correct} of ${state.guesses.total} right · best streak ${state.guesses.best} (your record: ${best}).`;
        crowdSum.hidden = false;
    } else if (state.withCrowd.total) {
        crowdSum.textContent = `You sided with the fan majority in ${state.withCrowd.agree} of ${state.withCrowd.total} fights.`;
        crowdSum.hidden = false;
    } else {
        crowdSum.hidden = true;
    }
    $('[data-road]').innerHTML = state.history.filter((match) => match.winner === champion.n).map((match) => {
        const foe = state.byName.get(match.loser);
        const pct = match.percent;
        return `<li><span class="rnd">${roundShort(match.round, state.rounds)}</span>${foe ? `<img src="${foe.i}" alt="" width="30" height="24" loading="lazy">` : '<span></span>'}<span>beat ${escapeHtml(match.loser)}</span><span class="pct${pct < 50 ? ' upset' : ''}" title="Win chance by the stats">${pct}%</span></li>`;
    }).join('');
    $('[data-champ-link]').href = `/stats/${champion.s}`;
    $('[data-reward]').hidden = true;
    keepBox.hidden = true;
    sfx.win();
    confetti();
    paintReward(await complete());
}

async function share() {
    const champion = $('[data-champ]').textContent;
    const text = `${champion} won my ${state.size}-animal tournament on Animal Battle Stats. Who wins yours?`;
    const url = 'https://animalbattlestats.com/tournament';
    try {
        if (navigator.share) await navigator.share({ title: 'Animal tournament', text, url });
        else {
            await navigator.clipboard.writeText(`${text} ${url}`);
            toast('Copied to clipboard');
        }
    } catch { /* cancelled */ }
}

// ---------------------------------------------------------------- wiring

$$('[data-size]').forEach((button) => button.addEventListener('click', () => {
    state.size = Number(button.dataset.size);
    paintSetup();
}));
$$('[data-type]').forEach((button) => button.addEventListener('click', () => {
    state.type = button.dataset.type;
    paintSetup();
}));
$$('[data-info-tab]').forEach((tab) => tab.addEventListener('click', () => {
    $('[data-pane="setup"]').dataset.info = tab.dataset.infoTab;
    $$('[data-info-tab]').forEach((other) => other.setAttribute('aria-selected', String(other === tab)));
}));
answerFirst(root, '[data-start], [data-again], [data-new], [data-pick], [data-auto], [data-size], [data-type], [data-info-tab]');
startButton.addEventListener('click', start);
$('[data-guess-toggle]').addEventListener('click', () => {
    state.guessMode = !state.guessMode;
    store.set('abs:t-setup', { size: state.size, type: state.type, guess: state.guessMode });
    paintSetup();
    sfx.tab();
});
root.addEventListener('click', (event) => {
    const voteButton = event.target.closest('[data-vote]');
    if (voteButton) {
        voteAnimal(voteButton);
        return;
    }
    const target = event.target.closest('[data-pick]');
    if (target && root.dataset.stage === 'fight') pick(target.dataset.pick);
});
$('[data-auto="fight"]').addEventListener('click', statsPick);
$('[data-auto="round"]').addEventListener('click', simRound);
quitButton.addEventListener('click', () => {
    const label = quitButton.querySelector('span');
    if (!quitButton.hasAttribute('data-armed')) {
        quitButton.setAttribute('data-armed', '');
        label.textContent = 'Sure?';
        setTimeout(() => { quitButton.removeAttribute('data-armed'); label.textContent = 'Quit'; }, 2600);
        return;
    }
    quitButton.removeAttribute('data-armed');
    label.textContent = 'Quit';
    quitRanked();
    state.done = true;
    state.token += 1;
    showStage('setup');
    sfx.back();
});
$('[data-again]').addEventListener('click', start);
$('[data-new]').addEventListener('click', () => { showStage('setup'); paintRecent(); });
$('[data-share]').addEventListener('click', share);

document.addEventListener('keydown', (event) => {
    if (root.dataset.stage !== 'fight' || event.metaKey || event.ctrlKey || event.altKey) return;
    if (/input|textarea|select/i.test(document.activeElement?.tagName || '') || document.querySelector('dialog[open]')) return;
    const key = event.key.toLowerCase();
    if (key === 'arrowleft' || key === 'a') { event.preventDefault(); pick('a'); }
    else if (key === 'arrowright' || key === 'd') { event.preventDefault(); pick('b'); }
    else if (key === 's') { event.preventDefault(); statsPick(); }
    else if (key === 'g' && !state.busy) {
        event.preventDefault();
        state.guessMode = !state.guessMode;
        store.set('abs:t-setup', { size: state.size, type: state.type, guess: state.guessMode });
        paintStreak();
        paintCrowd();
        if (state.crowd) $('[data-crowd-total]').textContent = state.crowd.total ? `${state.crowd.total} ${state.crowd.total === 1 ? 'vote' : 'votes'}` : 'No votes yet';
        toast(state.guessMode ? 'Guess the crowd: on' : 'Guess the crowd: off');
    }
});
window.addEventListener('pagehide', quitRanked);
document.addEventListener('abs:user', paintMode);

paintSetup();
if (window.ABS_USER || window.ABS_AUTH === 'guest') paintMode();
document.addEventListener('abs:guest', paintMode);
loadVotes().then((map) => {
    state.voteMap = map;
    // A fight already on screen gets its vote buttons now.
    if (root.dataset.stage !== 'fight') return;
    for (const side of ['a', 'b']) {
        const tags = sides[side].querySelector('.t-tags');
        const name = sides[side].querySelector('.card-name')?.textContent;
        const animal = name && state.byName.get(name);
        if (tags && animal && !tags.querySelector('.t-vote')) tags.querySelector('.chip-cyan')?.insertAdjacentHTML('beforebegin', voteChips(animal));
    }
}).catch(() => {});
paintRecent();
loadRatings();
