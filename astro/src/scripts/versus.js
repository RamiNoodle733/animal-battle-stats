// Versus screen: pick two fighters, compare the tale of the tape, then watch an
// animated fight. Nothing is left to chance: the side the odds favour always
// wins, a 50-50 matchup ends in a draw (js/battle-engine.js outcome), and the
// same matchup always plays out the same way. Holding the screen (or Space)
// fast-forwards the fight.
// The odds stay hidden until the fight (or "Show"), so a call is a real call;
// once a matchup's odds have been seen, it can't be called.
// Either side can be a crowd (the count box: "500 gorillas vs 23 army ants"),
// scored by the engine's compareGroups, or the Human (scripts/human.js).
// The fight is on neutral ground with both sides at full ability; the Arena
// switch moves it onto land or into deep water for fun (never the default).
// CALL IT (signed in, 1 vs 1 only): pick the winner first. The server settles the
// call (once per matchup a day), pays BattlePoints and XP, and a right call
// builds a streak with a bonus, like the game's Who Would Win? show.
import engine from '../../../js/battle-engine.js';
import { loadAnimalIndex, escapeHtml, toast, artVars, showReward } from './site.js';
import { sfx, shake } from './sfx.js';
import { mountComments } from './comments.js';
import { measure } from './analytics.js';
import { trackFight } from './track.js';
import { HUMAN } from './human.js';
import { toModel, mathHtml } from './fighter.js';
import { paintRobloxMatchup } from './roblox-matchup.js';

// The engine is a UMD file shared with the server build: bundlers hand back
// its CommonJS export, plain browsers get the global.
const model = engine || globalThis.ABSBattleEngine;
const root = document.querySelector('[data-vs]');
// The title the page was built with: kept while the page shows its own matchup.
const builtTitle = document.title;
// The verdict the page was built with: it returns when the page is back on its own matchup.
const builtVerdict = root.querySelector('[data-verdict-text]')?.innerHTML || '';
const STATS = [
    ['attack', 'atk', 'Attack'], ['defense', 'def', 'Defense'], ['agility', 'agi', 'Agility'],
    ['stamina', 'sta', 'Stamina'], ['intelligence', 'int', 'Intelligence'], ['special', 'spl', 'Special']
];
const BIOME = { savanna: 'Savanna', forest: 'Forest', jungle: 'Jungle', wetlands: 'Wetlands', desert: 'Desert', mountains: 'Mountains', arctic: 'Arctic', ocean: 'Ocean' };
const STEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 20, 50, 100, 500, 1000, 5000, 10000, 100000, 1000000];
const MAX_COUNT = 1000000;
const fmt = (value) => (Number.isInteger(Number(value)) ? String(Number(value)) : Number(value).toFixed(1));
const num = (value) => Number(value).toLocaleString('en-US');

const state = { a: root.dataset.a, b: root.dataset.b, na: 1, nb: 1, arena: 'neutral', picking: 'b', fighting: false, index: new Map(), fan: null, sealedKey: null, result: null, peeked: null, speed: 1 };
const shareButton = root.querySelector('[data-share-open]');
const sides = { a: root.querySelector('[data-side="a"]'), b: root.querySelector('[data-side="b"]') };
const picker = root.querySelector('[data-picker]');
const grid = root.querySelector('[data-pk-grid]');
const search = root.querySelector('[data-pk-q]');
const announcer = root.querySelector('[data-announcer]');
const fightButton = root.querySelector('[data-fight]');
const callBox = root.querySelector('[data-call]');
const callNote = root.querySelector('[data-call-note]');
const callStreak = root.querySelector('[data-call-streak]');
const robloxButton = root.querySelector('[data-rbx-play]');
const CALL_NOTE = 'Pick who wins, then watch the fight. Right calls build a streak.';

// "Gorilla" -> "Gorillas", "Gray Wolf" -> "Gray Wolves"; the last word only.
const SAME = new Set(['fish', 'sheep', 'deer', 'moose', 'bison', 'buffalo', 'squid', 'salmon', 'trout', 'shrimp', 'elk', 'swine', 'cattle', 'catfish', 'swordfish', 'tuna', 'pike', 'carp', 'grouper', 'sunfish', 'goldfish', 'piranha']);
const IRREGULAR = { wolf: 'wolves', mouse: 'mice', goose: 'geese', ox: 'oxen', human: 'humans', louse: 'lice', calf: 'calves', octopus: 'octopuses' };
function plural(name) {
    const words = String(name).split(' ');
    const last = words.pop();
    const lower = last.toLowerCase();
    let out;
    if (SAME.has(lower)) out = last;
    else if (IRREGULAR[lower]) out = last.charAt(0) + IRREGULAR[lower].slice(1);
    else if (/(s|x|z|ch|sh)$/i.test(last)) out = `${last}es`;
    else if (/[^aeiou]y$/i.test(last)) out = `${last.slice(0, -1)}ies`;
    else out = `${last}s`;
    return [...words, out].join(' ');
}
const label = (animal, count) => (count > 1 ? `${num(count)} ${plural(animal.n)}` : animal.n);

function weightText(kg) {
    if (!(kg > 0)) return '—';
    if (kg < 0.001) return `${fmt(Math.round(kg * 1e7) / 10)} mg`;
    if (kg < 1) return `${kg < 0.01 ? fmt(Math.round(kg * 10000) / 10) : Math.round(kg * 1000)} g`;
    if (kg >= 1000) return `${(kg / 1000).toFixed(1)} t`;
    return `${kg < 100 ? fmt(Math.round(kg * 10) / 10) : Math.round(kg)} kg`;
}
function lengthText(cm) { return cm > 0 ? (cm >= 100 ? `${(cm / 100).toFixed(2)} m` : `${fmt(cm)} cm`) : '—'; }
function speedText(mps) { return mps > 0 ? `${Math.round(mps * 3.6)} km/h` : '—'; }
function biteText(newtons) { return newtons > 0 ? `${Number(newtons).toLocaleString('en-US', { maximumFractionDigits: newtons < 10 ? 1 : 0 })} N` : '—'; }

// The engine's full answer for the matchup on screen: counts and arena included.
function scoreFight(a, b) {
    return model.compareGroups(toModel(a), toModel(b), state.na, state.nb, { arena: state.arena });
}
function probability(a, b) {
    return scoreFight(a, b).probability;
}

// How this matchup ends: 'a', 'b' or 'draw'. Always the same for the same matchup.
function ending(a, b) {
    const end = model.outcome(probability(a, b));
    return end === 'draw' ? 'draw' : end === 'left' ? 'a' : 'b';
}

// ---------------------------------------------------------------- sealed odds

const matchupKey = () => `${state.a}|${state.b}|${state.na}|${state.nb}${state.arena === 'neutral' ? '' : `|${state.arena}`}`;
function seal() {
    state.sealedKey = matchupKey();
    root.classList.add('is-sealed');
}
function reveal() {
    root.classList.remove('is-sealed');
    // Seen the odds (Show, or a fight without a call)? Then the result is known: no call.
    if (callBox.dataset.state === 'open') {
        state.peeked = matchupKey();
        resetCall();
    }
}
root.querySelector('[data-reveal-btn]').addEventListener('click', () => { sfx.flip(); reveal(); });
root.querySelector('[data-hide-chance]').addEventListener('click', () => { sfx.flip(); root.classList.add('is-sealed'); });

// ---------------------------------------------------------------- render

function paintCrowd(side, animal) {
    const count = side === 'a' ? state.na : state.nb;
    const node = sides[side];
    const art = node.querySelector('[data-f-art]');
    art.querySelectorAll('img.ghost').forEach((img) => img.remove());
    art.classList.toggle('is-crowd', count > 1);
    const main = art.querySelector('img:not(.ghost)');
    for (let index = Math.min(2, count - 1); index >= 1; index -= 1) {
        const ghost = main.cloneNode();
        ghost.classList.add('ghost', `g${index}`);
        ghost.alt = '';
        ghost.removeAttribute('fetchpriority');
        art.insertBefore(ghost, main);
    }
    const badge = node.querySelector('[data-crowd]');
    badge.hidden = count < 2;
    badge.textContent = `×${num(count)}`;
    node.querySelector('[data-f-count-label]').textContent = count > 1 ? `${num(count)}×` : '';
    node.querySelector('[data-count-box]').classList.toggle('is-crowd', count > 1);
    const input = node.querySelector('[data-count]');
    if (Number(input.value) !== count) input.value = String(count);
    input.setAttribute('aria-label', `How many ${animal ? plural(animal.n).toLowerCase() : 'fighters'}`);
}

// The fighter's name links to its animal page. The Human has no page, so its name is
// plain text: the element is swapped between a link and a span as fighters change.
function nameLink(node, href) {
    const current = node.querySelector('[data-f-link]');
    const tag = href ? 'A' : 'SPAN';
    let name = current;
    if (current.tagName !== tag) {
        name = document.createElement(tag);
        for (const attribute of current.attributes) {
            if (attribute.name !== 'href') name.setAttribute(attribute.name, attribute.value);
        }
        name.append(...current.childNodes);
        current.replaceWith(name);
    }
    if (href) name.href = href;
}

function paintFighter(side, animal) {
    const node = sides[side];
    const tierClass = animal.h ? 'h' : animal.tier.toLowerCase();
    node.className = node.className.replace(/tier-\w/, `tier-${tierClass}`).replace(/bio-\w+/, `bio-${animal.b}`);
    node.classList.toggle('is-human', Boolean(animal.h));
    node.querySelector('[data-f-name]').textContent = animal.n;
    const tier = node.querySelector('[data-f-tier]');
    tier.className = `tier-badge tier-${tierClass}`;
    tier.textContent = animal.h ? 'H' : animal.tier;
    tier.title = animal.h ? 'Human: not ranked with animals' : `${animal.tier} tier`;
    node.querySelector('[data-f-meta]').textContent = animal.h ? 'Human · not ranked with animals' : `${animal.cls} · ${BIOME[animal.b] || ''}`;
    node.querySelector('[data-f-rank]').textContent = animal.h ? '' : ` · #${animal.r}`;
    nameLink(node, animal.h ? null : `/stats/${animal.s}`);
    const img = node.querySelector('[data-f-art] img:not(.ghost)');
    img.removeAttribute('srcset');
    img.removeAttribute('sizes');
    img.src = animal.m;
    img.alt = animal.n;
    img.style.setProperty('--ar', animal.ar || 1);
    img.style.setProperty('--k', animal.k || 1);
    img.removeAttribute('width');
    img.removeAttribute('height');
    node.querySelector('.hp').className = 'hp';
    node.querySelector('[data-hp]').style.width = '100%';
    node.classList.remove('ko', 'winner', 'lunge', 'hit');
    paintCrowd(side, animal);
}

function paintRow(row, va, vb, ta, tb, pa = va, pb = vb) {
    const left = row.querySelector('[data-va]');
    const right = row.querySelector('[data-vb]');
    left.textContent = ta;
    right.textContent = tb;
    left.className = va > vb ? 'lead' : '';
    right.className = vb > va ? 'lead' : '';
    row.querySelector('[data-ba]').style.setProperty('--v', String(pa));
    row.querySelector('[data-bb]').style.setProperty('--v', String(pb));
}

function paintMatchup() {
    const a = state.index.get(state.a);
    const b = state.index.get(state.b);
    if (!a || !b) return;
    if (challengeKey !== matchupKey()) {
        challengeKey = null;
        friendPick = null;
        replyPick = null;
    }
    if (state.sealedKey !== matchupKey()) {
        seal();
        state.result = null;
        for (const side of ['a', 'b']) {
            sides[side].classList.remove('ko', 'winner', 'draw');
            setHp(side, 100);
        }
        fightButton.querySelector('span').textContent = 'Fight';
        shareButton?.classList.remove('ready');
    }
    paintChallenge(a, b);
    const result = scoreFight(a, b);
    const odds = result.probability;
    const oddsA = Math.round(odds * 100);
    const oddsB = 100 - oddsA;
    const draw = ending(a, b) === 'draw';
    const winnerSide = oddsA >= 50 ? 'a' : 'b';
    const winner = winnerSide === 'a' ? a : b;
    const edge = Math.max(oddsA, oddsB);
    const strength = draw ? 'dead even' : edge >= 85 ? 'decisive' : edge >= 70 ? 'clear edge' : edge >= 58 ? 'slight edge' : 'toss-up';
    root.querySelector('[data-t-a]').textContent = label(a, state.na);
    root.querySelector('[data-t-b]').textContent = label(b, state.nb);
    const oa = root.querySelector('[data-chance-a]');
    const ob = root.querySelector('[data-chance-b]');
    // Each side keeps room for its number, and the two widths add up to the bar (1% against 99% is common now).
    const widthA = Math.min(92, Math.max(8, oddsA));
    oa.style.setProperty('--p', `${widthA}%`);
    ob.style.setProperty('--p', `${100 - widthA}%`);
    oa.textContent = `${oddsA}%`;
    ob.textContent = `${oddsB}%`;
    root.querySelector('[data-winner]').textContent = draw ? 'Draw' : label(winner, winnerSide === 'a' ? state.na : state.nb);
    root.querySelector('[data-strength]').textContent = strength;

    for (const [key, short] of STATS) {
        const va = Number(a[short]) || 0;
        const vb = Number(b[short]) || 0;
        paintRow(root.querySelector(`[data-stat="${key}"]`), va, vb, fmt(va), fmt(vb));
    }
    const ratio = (x, y) => { const max = Math.max(x || 0, y || 0); return max > 0 ? [((x || 0) / max) * 100, ((y || 0) / max) * 100] : [0, 0]; };
    const facts = {
        weight: [a.w, b.w, weightText(a.w), weightText(b.w)],
        speed: [a.v, b.v, speedText(a.v), speedText(b.v)],
        bite: [a.bf, b.bf, biteText(a.bf), biteText(b.bf)],
        size: [a.len || a.ht, b.len || b.ht, lengthText(a.len || a.ht), lengthText(b.len || b.ht)]
    };
    for (const [key, [va, vb, ta, tb]] of Object.entries(facts)) {
        const row = root.querySelector(`[data-fact="${key}"]`);
        if (!row) continue;
        const [pa, pb] = ratio(va, vb);
        paintRow(row, va || 0, vb || 0, ta, tb, pa, pb);
    }

    const elsewhere = state.arena !== 'neutral';
    root.querySelectorAll('[data-arena]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.arena === state.arena)));
    const arenaNote = root.querySelector('[data-arena-note]');
    if (arenaNote) {
        // "On land: the Great White Shark cannot fight; the Rhinoceros is at home."
        arenaNote.hidden = !elsewhere;
        arenaNote.textContent = elsewhere
            ? `${model.ARENAS[state.arena].label}: ${[a, b].map((animal) => `the ${animal.n} ${model.GROUND_LEVELS[model.groundLevel(toModel(animal), state.arena)].replace(/ here$/, '')}`).join('; ')}.`
            : '';
    }
    const math = root.querySelector('[data-math]');
    if (math) math.innerHTML = mathHtml(result, { one: a.n, all: label(a, state.na), count: state.na }, { one: b.n, all: label(b, state.nb), count: state.nb });

    const verdict = root.querySelector('[data-verdict-text]');
    // The fight the page was built for: one against one, on neutral ground. Only a matchup page has a
    // written verdict of its own for it; the open Versus screen writes one for every fight.
    const ownPage = a.s === root.dataset.a && b.s === root.dataset.b && state.na === 1 && state.nb === 1 && !elsewhere;
    const ownMatchup = ownPage && builtVerdict.trim() !== '';
    if (verdict && ownMatchup && verdict.dataset.rewritten) {
        // Back on the page's own matchup: its written verdict, questions and links return.
        verdict.innerHTML = builtVerdict;
        delete verdict.dataset.rewritten;
        root.querySelector('[data-faq]')?.removeAttribute('hidden');
        document.querySelectorAll('[data-pair-extra]').forEach((element) => element.removeAttribute('hidden'));
        root.querySelector('.verdict-cards')?.removeAttribute('hidden');
    } else if (verdict && !ownMatchup) {
        const loser = winner === a ? b : a;
        const leads = STATS.filter(([, short]) => (winner[short] || 0) > (loser[short] || 0)).map(([, , name]) => name.toLowerCase());
        const crowd = state.na > 1 || state.nb > 1;
        const place = elsewhere ? ` ${model.ARENAS[state.arena].label.toLowerCase()}` : '';
        const opening = draw
            ? `This ${crowd ? 'group fight' : 'matchup'}${place} is dead even: the Animal Battle Stats model puts it at 50-50, so the fight ends in a draw.`
            : `${escapeHtml(label(winner, winnerSide === 'a' ? state.na : state.nb))} win${winnerSide === 'a' ? (state.na > 1 ? '' : 's') : (state.nb > 1 ? '' : 's')} this ${crowd ? 'group fight' : 'matchup'}${place} ${edge}% of the time in the Animal Battle Stats model (${strength}).`;
        // What moved the result besides the ratings and body weight.
        const notes = [];
        for (const item of result.adjustments) {
            const who = item.side === 'left' ? a : b;
            if (item.key === 'specialist') notes.push(item.why);
            else if (item.key === 'arena') notes.push(`The ${who.n} ${item.why}.`);
        }
        if (result.stranded) notes.push('Neither can fight here, so this is the neutral result.');
        if (crowd) {
            notes.push('Ten times the numbers counts about the same as ten times the body weight.');
            for (const [animal, count] of [[a, state.na], [b, state.nb]]) {
                if (count > 1 && !animal.tm) notes.push(`${plural(animal.n)} do not fight as a team, so their numbers count for a little less.`);
                if (count > 1 && animal.cw) notes.push('Unarmed people have no claws, teeth or horns, and only a few can reach one animal at once, so a crowd of them counts for much less than its numbers.');
            }
        }
        verdict.dataset.rewritten = '1';
        verdict.innerHTML = `<p>${opening}${notes.length ? ` ${escapeHtml(notes.join(' '))}` : ''} One on one, the ${escapeHtml(winner.n)} leads in ${leads.length} of 6 battle stats${leads.length ? ` (${leads.join(', ')})` : ''}, with a power index of ${fmt(winner.p)} against ${fmt(loser.p)}.</p>
            <p>${a.h || b.h ? 'The Human is an average adult man, unarmed and untrained. ' : ''}Open each animal's profile for sources, measurements and how it fights.</p>`;
        root.querySelector('[data-faq]')?.setAttribute('hidden', '');
        // so does the written breakdown and its links to the two animals' other fights (under the fight screen,
        // outside this component's root)
        document.querySelectorAll('[data-pair-extra]').forEach((element) => element.setAttribute('hidden', ''));
        // the page's own battle-card picture belongs to its own matchup
        root.querySelector('.verdict-cards')?.setAttribute('hidden', '');
    }

    root.querySelector('[data-fan-a]').textContent = label(a, state.na);
    root.querySelector('[data-fan-b]').textContent = label(b, state.nb);
    const params = matchupParams(a, b);
    if (challengeKey) {
        params.set('challenge', '1');
        if (friendPick) params.set('pick', friendPick);
    }
    // A matchup page keeps its own address until the matchup changes.
    if ((location.pathname === '/compare' || !ownPage) && location.search !== `?${params}`) history.replaceState(null, '', `/compare?${params}`);
    // While the page shows its own matchup it keeps the title it was built with (the one written for search results).
    document.title = ownPage ? builtTitle : `${label(a, state.na)} vs ${label(b, state.nb)}: Who Would Win? | Animal Battle Stats`;
    // The Roblox game plays one animal against one, so a crowd or the Human hides PLAY THIS MATCHUP IN ROBLOX.
    const oneOnOne = state.na === 1 && state.nb === 1 && !a.h && !b.h;
    paintRobloxMatchup(robloxButton, oneOnOne ? a : null, oneOnOne ? b : null);
    loadFanVotes(a, b);
    document.dispatchEvent(new CustomEvent('abs:matchup'));
}

// ---------------------------------------------------------------- arena

// Neutral ground is the fight the site scores. Land and deep water are a what-if.
root.querySelectorAll('[data-arena]').forEach((button) => button.addEventListener('click', () => {
    if (state.fighting || state.arena === button.dataset.arena) return;
    state.arena = button.dataset.arena;
    sfx.select();
    paintMatchup();
}));

// ---------------------------------------------------------------- counts

function setCount(side, value) {
    const count = Math.max(1, Math.min(MAX_COUNT, Math.floor(Number(value) || 1)));
    if (state[`n${side}`] === count) { paintCrowd(side, state.index.get(state[side])); return; }
    state[`n${side}`] = count;
    paintCrowd(side, state.index.get(state[side]));
    paintMatchup();
}

for (const side of ['a', 'b']) {
    const box = sides[side].querySelector('[data-count-box]');
    const input = box.querySelector('[data-count]');
    box.querySelectorAll('[data-count-step]').forEach((button) => button.addEventListener('click', () => {
        if (state.fighting) return;
        const current = state[`n${side}`];
        const up = Number(button.dataset.countStep) > 0;
        const next = up ? STEPS.find((step) => step > current) || MAX_COUNT : [...STEPS].reverse().find((step) => step < current) || 1;
        sfx.select();
        setCount(side, next);
    }));
    input.addEventListener('change', () => { if (!state.fighting) setCount(side, input.value); });
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') input.blur(); });
    input.addEventListener('focus', () => input.select());
}

// ---------------------------------------------------------------- picker

function cardHtml(animal) {
    return `<button type="button" class="pk-card${[state.a, state.b].includes(animal.s) ? ' is-current' : ''}${animal.h ? ' is-human' : ''}" data-pk-slug="${animal.s}">
        <span class="pk-art"><img src="${animal.i}" alt="" style="${artVars(animal)}" width="96" height="96" loading="lazy" decoding="async"></span>
        <b>${escapeHtml(animal.n)}</b>
    </button>`;
}

// Search the complete roster, but build the cards only while a player is choosing.
const batchSize = 36;
let matches = [];
let shown = 0;
function moreCards() {
    grid.querySelector('[data-pk-more]')?.remove();
    const batch = matches.slice(shown, shown + batchSize);
    shown += batch.length;
    grid.insertAdjacentHTML('beforeend', batch.map(cardHtml).join(''));
    if (shown < matches.length) {
        grid.insertAdjacentHTML('beforeend', '<button type="button" class="btn" data-pk-more>More animals</button>');
    }
}
// Keep both sides in the same order until the player asks to shuffle again.
// The original index is ordered by power and is still used by comparisons.
let roster = [];
const alphabetical = root.querySelector('[data-pk-alpha]');
function shuffleRoster() {
    roster = [...state.index.values()].filter((animal) => !animal.h);
    for (let i = roster.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [roster[i], roster[j]] = [roster[j], roster[i]];
    }
    roster.unshift(HUMAN);
    alphabetical.setAttribute('aria-pressed', 'false');
}
root.querySelector('[data-pk-shuffle]').addEventListener('click', () => {
    shuffleRoster();
    search.value = '';
    filterCards();
});
alphabetical.addEventListener('click', () => {
    alphabetical.setAttribute('aria-pressed', String(alphabetical.getAttribute('aria-pressed') !== 'true'));
    filterCards();
});
function filterCards() {
    const needle = search.value.trim().toLowerCase();
    matches = roster.filter((animal) => animal.n.toLowerCase().includes(needle));
    if (needle || alphabetical.getAttribute('aria-pressed') === 'true') {
        const prefix = (animal) => Number(animal.n.toLowerCase().startsWith(needle));
        matches.sort((a, b) => prefix(b) - prefix(a) || a.n.localeCompare(b.n, 'en'));
    }
    shown = 0;
    grid.replaceChildren();
    grid.scrollTop = 0;
    moreCards();
    if (!matches.length) grid.innerHTML = '<p role="status">No matching animals</p>';
}
grid.addEventListener('scroll', () => {
    if (shown < matches.length && grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 240) moreCards();
}, { passive: true });

function openPicker(side) {
    if (state.fighting) return;
    state.picking = side;
    root.querySelector('[data-picker-title]').textContent = `Fighter ${side === 'a' ? '1' : '2'}`;
    search.value = '';
    filterCards();
    sfx.whoosh();
    picker.showModal();
    // Phones keep the keyboard closed until the search box is tapped.
    if (matchMedia('(pointer: fine)').matches) search.focus({ preventScroll: true });
    grid.scrollTop = 0;
}

function choose(slug) {
    if (state.fighting) return;
    const animal = state.index.get(slug);
    if (!animal) return;
    const other = state.picking === 'a' ? state.b : state.a;
    if (slug === other) { sfx.error(); toast('Pick a different fighter'); return; }
    state[state.picking] = slug;
    paintFighter(state.picking, animal);
    sfx.flip();
    picker.close();
    paintMatchup();
}

root.querySelectorAll('[data-pick]').forEach((button) => button.addEventListener('click', () => openPicker(button.dataset.pick)));
root.querySelectorAll('[data-f-art]').forEach((art) => art.addEventListener('click', () => openPicker(art.closest('[data-side]').dataset.side)));
root.querySelector('[data-pk-close]').addEventListener('click', () => picker.close());
picker.addEventListener('click', (event) => { if (event.target === picker) picker.close(); });
grid.addEventListener('click', (event) => {
    if (event.target.closest('[data-pk-more]')) { moreCards(); return; }
    const card = event.target.closest('[data-pk-slug]');
    if (card) choose(card.dataset.pkSlug);
});
search.addEventListener('input', filterCards);
search.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const first = grid.querySelector('.pk-card:not([hidden])');
    if (first) choose(first.dataset.pkSlug);
});

// ---------------------------------------------------------------- call it

function paintGoal(calls, next = false) {
    if (!calls) return;
    root.querySelector('[data-pick-goal]').hidden = false;
    root.querySelector('[data-pick-label]').textContent = calls.complete
        ? 'Daily calls complete ✓'
        : `${calls.progress}/${calls.goal} today · +${calls.xp} XP & ${calls.coins} BP at ${calls.goal}`;
    root.querySelector('[data-pick-next]').hidden = !next;
}
root.querySelector('[data-pick-next]').addEventListener('click', randomMatchup);

function paintStreak(streak) {
    callStreak.hidden = !(streak > 0);
    callStreak.textContent = `Streak ${streak}`;
}

function resetCall() {
    const a = state.index.get(state.a);
    const b = state.index.get(state.b);
    const crowd = state.na > 1 || state.nb > 1 || a?.h || b?.h;
    const draw = a && b && ending(a, b) === 'draw';
    const peeked = state.peeked === matchupKey();
    const elsewhere = state.arena !== 'neutral';
    paintGoal(window.ABS_USER?.economy?.dailyCalls);
    callBox.dataset.state = crowd || elsewhere || draw || peeked ? 'off' : 'open';
    callBox.querySelectorAll('[data-vote-side]').forEach((button) => button.classList.remove('picked', 'right', 'wrong'));
    callNote.textContent = crowd ? 'Calls are for one animal against one animal. Fight to see who wins.'
        : elsewhere ? 'Calls are for neutral ground. Fight to see who wins here.'
        : draw ? 'Dead even: this one ends in a draw, so there is no winner to call.'
            : peeked ? 'You have seen how this one ends, so it can\'t be called. Pick another matchup to call.'
                : CALL_NOTE;
    paintStreak(window.ABS_USER?.economy?.callStreak || 0);
}

// Shows a finished call: which pick won, the payout and the streak.
function paintCall(call, a, reward = null, earlier = false) {
    callBox.dataset.state = 'called';
    reveal();
    const pickedSide = call.votedFor === a.n ? 'a' : 'b';
    callBox.querySelectorAll('[data-vote-side]').forEach((button) => {
        const mine = button.dataset.voteSide === pickedSide;
        button.classList.toggle('picked', mine);
        button.classList.toggle('right', mine && call.correct);
        button.classList.toggle('wrong', mine && !call.correct);
    });
    const winner = escapeHtml(call.winner);
    if (earlier) {
        callNote.innerHTML = `You called <b>${escapeHtml(call.votedFor)}</b> today and <b>${winner}</b> won. Call another matchup, or this one again tomorrow.`;
    } else if (call.correct) {
        const streak = reward?.call?.streak || 0;
        callNote.innerHTML = `<b>You called it!</b> ${winner} won${streak > 1 ? `: ${streak} right in a row` : ''}.`;
    } else {
        callNote.innerHTML = `<b>${winner}</b> won this one. Your streak starts again on the next call.`;
    }
    paintGoal(reward?.economy?.dailyCalls || window.ABS_USER?.economy?.dailyCalls, true);
    if (reward?.call) paintStreak(reward.call.streak);
}

let fanRequest = 0;
async function loadFanVotes(a, b) {
    const request = ++fanRequest;
    // Friend rounds are local. A prior account vote would reveal the answer.
    if (friendPick) return;
    const paBox = root.querySelector('[data-fan-pa]');
    const pbBox = root.querySelector('[data-fan-pb]');
    paBox.textContent = '';
    pbBox.textContent = '';
    resetCall();
    if (!window.ABS_AUTH || a.h || b.h || state.na > 1 || state.nb > 1) return;
    try {
        const response = await fetch(`/api/battles?action=matchup_votes&animal1=${encodeURIComponent(a.n)}&animal2=${encodeURIComponent(b.n)}`, {
            credentials: 'same-origin',
            headers: { Accept: 'application/json', ...(window.ABS_TOKEN ? { Authorization: `Bearer ${window.ABS_TOKEN}` } : {}) }
        });
        const body = await response.json();
        if (request !== fanRequest || !body.success || state.a !== a.s || state.b !== b.s || state.na > 1 || state.nb > 1) return;
        state.fan = body.data;
        if (body.data.totalVotes > 0) {
            paBox.textContent = `${body.data.animal1Percentage}% of fans`;
            pbBox.textContent = `${body.data.animal2Percentage}% of fans`;
        }
        if (body.myCall) paintCall(body.myCall, a, null, true);
    } catch { /* fan votes are optional */ }
}

async function callFight(button) {
    const a = state.index.get(state.a);
    const b = state.index.get(state.b);
    if (!a || !b || state.fighting || callBox.dataset.state !== 'open') return;
    if (!window.ABS_USER) {
        sfx.error();
        callNote.innerHTML = `<a href="/login?returnTo=${encodeURIComponent(location.pathname + location.search)}">Log in</a> to call fights: every call pays BattlePoints and XP.`;
        callNote.style.display = 'block';
        return;
    }
    const votedFor = button.dataset.voteSide === 'a' ? a.n : b.n;
    callBox.dataset.state = 'busy';
    button.classList.add('picked');
    sfx.select();
    const response = await fetch('/api/battles?action=matchup_votes', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(window.ABS_TOKEN ? { Authorization: `Bearer ${window.ABS_TOKEN}` } : {}) },
        body: JSON.stringify({ animal1: a.n, animal2: b.n, votedFor })
    }).catch(() => null);
    const body = await response?.json().catch(() => null);
    if (body?.draw) { sfx.error(); resetCall(); return; }
    if (!response?.ok || !body?.success) {
        sfx.error();
        toast(response?.status === 429 ? 'Slow down a little, then call again.' : 'That call did not go through. Try again soon.');
        resetCall();
        return;
    }
    if (!body.call) { resetCall(); loadFanVotes(a, b); return; }
    if (body.duplicate) { paintCall(body.call, a, null, true); return; }
    callNote.innerHTML = `You picked <b>${escapeHtml(votedFor)}</b>. Here it comes…`;
    await fight(body.call.winner === a.n ? 'a' : 'b');
    paintCall(body.call, a, body.reward);
    if (body.reward) showReward(body.reward, button);
    // a fight called right wins the backed animal's card (lib/collection.js)
    if (body.card) setTimeout(() => { sfx.win(); toast(`You won the ${body.card.name} card! See it in your collection.`); }, 1400);
    if (window.ABS_USER && body.reward?.call) window.ABS_USER.economy = { ...window.ABS_USER.economy, callStreak: body.reward.call.streak };
}

root.querySelectorAll('[data-vote-side]').forEach((button) => button.addEventListener('click', () => callFight(button)));
function onSession() {
    paintGoal(window.ABS_USER?.economy?.dailyCalls);
    paintStreak(window.ABS_USER?.economy?.callStreak || 0);
    const a = state.index.get(state.a);
    const b = state.index.get(state.b);
    if (a && b) loadFanVotes(a, b);
}
document.addEventListener('abs:user', onSession);
document.addEventListener('abs:guest', onSession);

// ---------------------------------------------------------------- the fight

// Fight time runs at state.speed: holding the screen or Space fast-forwards it.
const FAST = 4;
function fightWait(ms) {
    return new Promise((resolve) => {
        let left = ms;
        let last = performance.now();
        const tick = (now) => {
            left -= (now - last) * state.speed;
            last = now;
            if (left <= 0) resolve();
            else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    });
}

function say(html, ms = 800) {
    announcer.innerHTML = html;
    return fightWait(ms).then(() => { announcer.innerHTML = ''; });
}

function spawn(side, className, text = '') {
    const fx = sides[side].querySelector('[data-fx]');
    const node = document.createElement('span');
    node.className = className;
    node.textContent = text;
    fx.appendChild(node);
    setTimeout(() => node.remove(), 1000);
}

function setHp(side, value) {
    const hp = sides[side].querySelector('.hp');
    hp.querySelector('[data-hp]').style.width = `${Math.max(0, value)}%`;
    hp.classList.toggle('mid', value <= 55 && value > 25);
    hp.classList.toggle('low', value <= 25);
}

// A small seeded generator (mulberry32): the same matchup always gets the same
// fight, blow for blow.
function seeded(text) {
    let hash = 1779033703 ^ text.length;
    for (let index = 0; index < text.length; index += 1) {
        hash = Math.imul(hash ^ text.charCodeAt(index), 3432918353);
        hash = (hash << 13) | (hash >>> 19);
    }
    let seed = hash >>> 0;
    return () => {
        seed = (seed + 0x6d2b79f5) >>> 0;
        let t = seed;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Plans the fight to its fixed ending ('a', 'b' or 'draw'): both sides trade
// blows, a bigger edge means a more lopsided fight, the winner lands the final
// hit, and a draw goes the distance with both still standing.
function planFight(a, b, odds, end) {
    const rng = seeded(matchupKey());
    const other = (side) => (side === 'a' ? 'b' : 'a');
    const draw = end === 'draw';
    const winner = draw ? null : end;
    const loser = draw ? null : other(end);
    const edge = Math.abs(odds - 0.5) * 2;
    const exchanges = draw ? 8 + Math.round(rng() * 2) : Math.max(5, Math.round(9 - edge * 4 + rng() * 2));
    let first = (a.agi || 0) >= (b.agi || 0) ? 'a' : 'b';
    if (rng() < 0.25) first = other(first);
    const turns = Array.from({ length: exchanges }, (_, index) => (index % 2 === 0 ? first : other(first)));
    if (!draw && turns[turns.length - 1] !== winner) turns.push(winner);
    // Damage each side takes over the fight.
    const taken = draw
        ? (() => { const left = 14 + Math.round(rng() * 10); return { a: 100 - left, b: 100 - left }; })()
        : { [loser]: 100, [winner]: 100 - Math.round(15 + edge * 55 + rng() * 12) };
    const split = (total, count) => {
        const weights = Array.from({ length: count }, () => 0.6 + rng());
        const sum = weights.reduce((acc, value) => acc + value, 0);
        return weights.map((value) => (value / sum) * total);
    };
    const hitsOn = (side) => turns.filter((attacker) => attacker !== side).length;
    const damage = { a: split(taken.a, hitsOn('a')), b: split(taken.b, hitsOn('b')) };
    const used = { a: 0, b: 0 };
    const fighters = { a, b };
    return {
        winner,
        loser,
        draw,
        steps: turns.map((attacker, index) => {
            const defender = other(attacker);
            const amount = damage[defender][used[defender]++];
            const special = amount > 26 || (!draw && index === turns.length - 1 && attacker === winner);
            const moves = fighters[attacker].ab || [];
            return { attacker, defender, amount, special, move: special && moves.length ? moves[index % moves.length] : null };
        })
    };
}

// Hold to fast-forward: anywhere on the screen, the button, or Space / Enter.
const fastButton = root.querySelector('[data-ff]');
function setSpeed(fast) {
    const speed = fast && state.fighting ? FAST : 1;
    if (state.speed === speed) return;
    state.speed = speed;
    root.style.setProperty('--fs', String(speed));
    root.classList.toggle('is-fast', speed > 1);
    fastButton?.setAttribute('aria-pressed', String(speed > 1));
}
root.addEventListener('pointerdown', (event) => {
    if (!state.fighting || event.button > 0) return;
    setSpeed(true);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) document.addEventListener(type, () => setSpeed(false));
root.addEventListener('contextmenu', (event) => { if (state.fighting) event.preventDefault(); });
const typing = (target) => target?.closest?.('input, textarea, select, [contenteditable="true"]');
document.addEventListener('keydown', (event) => {
    if (!state.fighting || ![' ', 'Enter'].includes(event.key) || typing(event.target)) return;
    event.preventDefault();
    setSpeed(true);
});
document.addEventListener('keyup', (event) => { if ([' ', 'Enter'].includes(event.key)) setSpeed(false); });
window.addEventListener('blur', () => setSpeed(false));

// `forced` = how a called fight ends, as the server settled it ('a' or 'b');
// otherwise the matchup's own ending.
async function fight(forced = null) {
    if (state.fighting) return;
    const a = state.index.get(state.a);
    const b = state.index.get(state.b);
    if (!a || !b) return;
    state.fighting = true;
    root.classList.add('is-fighting');
    fightButton.disabled = true;
    trackFight(label(a, state.na), label(b, state.nb));
    if (challengeKey === matchupKey()) {
        measure('challenge_play');
        if (!friendPick) {
            challengeKey = null;
            root.querySelector('[data-challenge-note]').hidden = true;
        }
    }
    measure('matchup_play', { matchup_type: state.na > 1 || state.nb > 1 ? 'group' : a.h || b.h ? 'human' : 'duel', arena: state.arena });
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const beat = reduced ? 250 : 520;
    const hp = { a: 100, b: 100 };
    for (const side of ['a', 'b']) { setHp(side, 100); sides[side].classList.remove('ko', 'winner', 'draw'); }
    const odds = probability(a, b);
    const plan = planFight(a, b, odds, forced || ending(a, b));

    for (const count of ['3', '2', '1']) { sfx.countdown(); await say(`<span class="big">${count}</span>`, reduced ? 200 : 420); }
    sfx.go();
    await say('<span class="big">Fight!</span>', reduced ? 250 : 550);

    for (const step of plan.steps) {
        const attacker = step.attacker === 'a' ? a : b;
        if (step.move) {
            sfx.whoosh();
            await say(`<span class="move">${escapeHtml(attacker.n)}: ${escapeHtml(step.move)}!</span>`, reduced ? 250 : 650);
        }
        sides[step.attacker].classList.add('lunge');
        await fightWait(beat * 0.35);
        sides[step.defender].classList.add('hit');
        hp[step.defender] = Math.max(0, hp[step.defender] - step.amount);
        setHp(step.defender, hp[step.defender]);
        spawn(step.defender, 'burst');
        spawn(step.defender, `dmg${step.special ? ' crit' : ''}`, `-${Math.round(step.amount)}`);
        if (step.special) { sfx.crit(); shake(root, 1.2); } else sfx.hit();
        await fightWait(beat * 0.4);
        sides[step.attacker].classList.remove('lunge');
        sides[step.defender].classList.remove('hit');
        await fightWait(beat * 0.35);
    }

    if (plan.draw) {
        // the bell: both still standing, dead even
        sfx.go();
        await say('<span class="big">Time!</span>', reduced ? 300 : 800);
        sides.a.classList.add('draw');
        sides.b.classList.add('draw');
        sfx.flip();
        reveal();
        announcer.innerHTML = '<span class="big">Draw!<br><small style="font-size:.4em">Dead even on the stats</small></span>';
    } else {
        setHp(plan.loser, 0);
        sides[plan.loser].classList.add('ko');
        sfx.ko();
        shake(root, 1.6);
        await say('<span class="big">K.O.!</span>', reduced ? 300 : 900);
        sides[plan.winner].classList.add('winner');
        const winnerCount = plan.winner === 'a' ? state.na : state.nb;
        const winnerName = label(plan.winner === 'a' ? a : b, winnerCount);
        sfx.win();
        reveal();
        announcer.innerHTML = `<span class="big">${escapeHtml(winnerName)} win${winnerCount > 1 ? '' : 's'}</span>`;
    }
    await fightWait(reduced ? 600 : 1800);
    announcer.innerHTML = '';
    state.fighting = false;
    root.classList.remove('is-fighting');
    setSpeed(false);
    fightButton.disabled = false;
    fightButton.querySelector('span').textContent = 'Fight again';
    state.result = plan.draw ? 'draw' : plan.winner;
    if (friendPick) paintChallenge(a, b);
    shareButton?.classList.add('ready');
}

// ---------------------------------------------------------------- random matchup

function randomMatchup() {
    if (state.fighting) return;
    const pool = [...state.index.values()].filter((animal) => !animal.h);
    if (pool.length < 2) return;
    const first = pool[Math.floor(Math.random() * pool.length)];
    let second = first;
    while (second.s === first.s) second = pool[Math.floor(Math.random() * pool.length)];
    state.a = first.s;
    state.b = second.s;
    state.na = 1;
    state.nb = 1;
    paintFighter('a', first);
    paintFighter('b', second);
    sfx.whoosh();
    paintMatchup();
}
root.querySelector('[data-random]')?.addEventListener('click', randomMatchup);

// ---------------------------------------------------------------- share the face-off

// The link to share: a one-on-one fight that has its own page goes there, so
// the link preview shows this fight's cards; anything else, this screen.
function matchupParams(a, b) {
    const params = new URLSearchParams({ a: a.s, b: b.s });
    if (state.na > 1) params.set('na', String(state.na));
    if (state.nb > 1) params.set('nb', String(state.nb));
    if (state.arena !== 'neutral') params.set('arena', state.arena);
    return params;
}
let challengeKey = null;
let friendPick = null;
let replyPick = null;
const friendBox = root.querySelector('[data-friend-round]');
const friendNote = root.querySelector('[data-challenge-note]');
function paintChallenge(a, b) {
    friendNote.hidden = !challengeKey;
    friendBox.hidden = !friendPick;
    root.classList.toggle('friend-round', !!friendPick);
    if (!friendPick) return;
    const names = { a: label(a, state.na), b: label(b, state.nb) };
    const answer = state.result;
    friendNote.textContent = !answer ? `Your friend picked ${names[friendPick]}. Who wins?`
        : answer === 'draw' ? 'Draw! Neither side wins.'
        : !replyPick ? `${names[answer]} won. Your friend ${answer === friendPick ? 'was right' : 'missed it'}.`
        : replyPick === friendPick ? `You both picked ${names[friendPick]}. You were both ${answer === friendPick ? 'right' : 'wrong'}!`
        : answer === replyPick ? `You called it! ${names[answer]} won.` : `Your friend was right. ${names[answer]} won.`;
    for (const btn of friendBox.querySelectorAll('[data-friend-side]')) {
        const side = btn.dataset.friendSide;
        btn.textContent = names[side];
        btn.hidden = !!answer;
    }
    friendBox.querySelector('[data-reply]').hidden = !answer;
    const change = friendBox.querySelector('[data-add-one]');
    const loser = answer === 'a' ? 'b' : 'a';
    const next = state['n' + loser] + 1;
    change.hidden = !answer || answer === 'draw' || next > MAX_COUNT;
    if (!change.hidden) {
        change.textContent = 'Try ' + label(loser === 'a' ? a : b, next);
        change.onclick = () => {
            if (state.fighting) return;
            setCount(loser, next);
            measure('challenge_rematch');
            shareButton?.focus({ preventScroll: true });
            toast('Rematch ready. Use Share to send your pick.');
        };
    }
}
friendBox.querySelector('[data-reply]').addEventListener('click', () => shareButton?.click());
friendBox.querySelectorAll('[data-friend-side]').forEach((btn) => btn.addEventListener('click', () => {
    if (!friendPick || state.fighting || state.result) return;
    replyPick = btn.dataset.friendSide;
    measure('challenge_response');
    fight();
}));
let matchupPages = null;
async function shareLink(a, b) {
    const here = `${location.origin}/compare?${matchupParams(a, b)}`;
    if (state.na !== 1 || state.nb !== 1 || state.arena !== 'neutral') return here;
    try {
        matchupPages ||= Promise.race([
            fetch('/data/matchup-pages.json').then((response) => (response.ok ? response.json() : [])),
            new Promise((resolve) => { setTimeout(resolve, 1500, []); })
        ]).then((list) => new Set(list));
        const pages = await matchupPages;
        const slug = `${a.s}-vs-${b.s}`;
        return pages.has(slug) ? `${location.origin}/compare/${slug}` : here;
    } catch {
        return here;
    }
}

// The two fighters' cards squared up (scripts/share-card.js, loaded on demand):
// before the fight a challenge with the odds hidden, after it the result.
shareButton?.addEventListener('click', async () => {
    const a = state.index.get(state.a);
    const b = state.index.get(state.b);
    if (!a || !b || state.fighting) return;
    sfx.select();
    const la = label(a, state.na);
    const lb = label(b, state.nb);
    const challenge = matchupParams(a, b);
    challenge.set('challenge', '1');
    const snapshot = matchupKey();
    const revealed = !root.classList.contains('is-sealed');
    const result = state.result;
    const winner = result && result !== 'draw' ? label(result === 'a' ? a : b, result === 'a' ? state.na : state.nb) : null;
    try {
        const [{ shareMatchup }, { cardFromIndex }, url] = await Promise.all([import('./share-card.js'), import('./abs-card.js'), shareLink(a, b)]);
        if (snapshot !== matchupKey() || state.fighting) return;
        const total = state.index.size - 1;
        shareMatchup({
            a: cardFromIndex(a, total),
            b: cardFromIndex(b, total),
            na: state.na,
            nb: state.nb,
            labels: [la, lb],
            odds: revealed ? Math.round(probability(a, b) * 100) : null,
            result,
            url,
            text: result === 'draw' ? `${la} vs ${lb} ended in a draw: dead even on the stats. Who would you pick?` : result ? `${winner} won the fight. Who would you pick?` : `Who would win: ${la} or ${lb}? Make your call:`,
            challengeUrl: `${location.origin}/compare?${challenge}`,
            name: `${la} vs ${lb}`
        });
    } catch { toast('Could not open sharing. Check your connection.'); }
});

// ---------------------------------------------------------------- wiring

fightButton.addEventListener('click', () => fight());
root.querySelectorAll('[data-ctab]').forEach((tab) => tab.addEventListener('click', () => {
    root.querySelectorAll('[data-ctab]').forEach((other) => other.setAttribute('aria-selected', String(other === tab)));
    root.querySelectorAll('[data-cpane]').forEach((pane) => { pane.hidden = pane.dataset.cpane !== tab.dataset.ctab; });
    if (tab.dataset.ctab === 'talk') mountTalk();
}));

// Matchup comments, keyed like the server stores them ("A vs B", sorted).
const talkPane = root.querySelector('[data-cpane="talk"]');
function mountTalk() {
    const a = state.index.get(state.a);
    const b = state.index.get(state.b);
    if (!a || !b || !talkPane) return;
    const key = [a.n, b.n].sort().join(' vs ');
    if (talkPane.dataset.key === key) return;
    talkPane.dataset.key = key;
    delete talkPane.dataset.mounted;
    mountComments(talkPane, { comparisonKey: key });
}
document.addEventListener('abs:matchup', () => { if (talkPane && !talkPane.hidden) mountTalk(); });

loadAnimalIndex().then((list) => {
    state.index = new Map([[HUMAN.s, HUMAN], ...list.map((animal) => [animal.s, animal])]);
    shuffleRoster();
    if (picker.open) filterCards();
    grid.removeAttribute('aria-busy');
    const params = new URLSearchParams(location.search);
    const wantA = params.get('a') || params.get('animal');
    const wantB = params.get('b');
    state.na = Math.max(1, Math.min(MAX_COUNT, Math.floor(Number(params.get('na')) || 1)));
    state.nb = Math.max(1, Math.min(MAX_COUNT, Math.floor(Number(params.get('nb')) || 1)));
    const wantArena = params.get('arena');
    state.arena = wantArena && Object.prototype.hasOwnProperty.call(model.ARENAS, wantArena) ? wantArena : 'neutral';
    if (location.pathname === '/compare' && wantA && state.index.has(wantA)) {
        state.a = wantA;
        if (!wantB || !state.index.has(wantB) || wantB === wantA) {
            // Default opponent: the closest animal by power.
            const me = state.index.get(wantA);
            const rival = list.filter((animal) => animal.s !== wantA).sort((x, y) => Math.abs(x.p - me.p) - Math.abs(y.p - me.p))[0];
            state.b = rival.s;
        } else {
            state.b = wantB;
            if (params.get('challenge') === '1') {
                challengeKey = matchupKey();
                const pick = params.get('pick');
                friendPick = pick === 'a' || pick === 'b' ? pick : null;
                measure('challenge_open');
            }
        }
    }
    if (location.pathname === '/compare' && params.has('random') && !wantA) { randomMatchup(); return; }
    paintFighter('a', state.index.get(state.a));
    paintFighter('b', state.index.get(state.b));
    paintMatchup();
});
