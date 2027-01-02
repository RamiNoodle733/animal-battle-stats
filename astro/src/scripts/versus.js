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
// WHO WINS? (1 vs 1 only): picking the winner starts the fight. The server settles a
// player's call (once per matchup a day). Every call pays the same BattlePoints and XP and
// brings that animal's card, right or wrong. The streak of right calls is only shown.
// A guest's picks add up on the device until there is an account (keep-picks.js).
import engine from '../../../js/battle-engine.js';
import { loadAnimalIndex, escapeHtml, toast, artVars } from './site.js';
import { answerEarly, takeEarly } from './early-tap.js';
import { sfx, shake } from './sfx.js';
import { afterPicture, answerFirst } from './answer-first.js';
import { overPage } from './over-page.js';
import { mountComments } from './comments.js';
import { measure } from './analytics.js';
import { COUNTED } from '../lib/counted.mjs';
import { trackFight } from './track.js';
import { HUMAN } from './human.js';
import { toModel, mathHtml } from './fighter.js';
import { MAX_COUNT, matchupParams, readMatchup, cardPath, mirrorArt } from '../../../lib/challenge.mjs';
import { crowd } from '../../../lib/crowd.mjs';
import { mountUnits } from '../lib/matchup-units.mjs';
import { fewest, inShort } from '../lib/tale.mjs';
import { plural } from '../../../lib/animal-label.mjs';

// The engine is a UMD file shared with the server build: bundlers hand back
// its CommonJS export, plain browsers get the global.
const model = engine || globalThis.ABSBattleEngine;
const root = document.querySelector('[data-vs]');
const opening = document.getElementById('matchup-start');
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
const goalBox = root.querySelector('[data-pick-goal]');
const nextButton = root.querySelector('[data-pick-next]');
const sendButton = root.querySelector('[data-send]');
const friendNext = root.querySelector('[data-friend-next]');
const foot = root.querySelector('[data-foot]');
const keepBox = root.querySelector('[data-keep]');
const band = root.querySelector('[data-vs-band]');
const men = root.querySelector('[data-men]');
let bandPair = [root.dataset.a, root.dataset.b];
const CALL_NOTE = 'Pick who wins, then watch the fight.';

const label = (animal, count) => (count > 1 ? `${num(count)} ${plural(animal.n)}` : animal.n);

const paintMeasurements = mountUnits(root, paintRow);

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
// What the foot of the screen is for: to 'ask' who wins, to start a 'fight' nobody can call, and once it is over what came of the
// pick ('told'), what comes next ('seen') or a guest's way to an account ('offer'). A friend's round ('friend') has its own, and once
// it is 'answered' goes on like any other. After a fight a friend is one tap away.
let offering = false;
function dress() {
    const { state: call } = callBox.dataset;
    const sealed = root.classList.contains('is-sealed');
    keepBox.hidden = !offering;
    const now = challengeKey ? (state.result ? 'answered' : 'friend') : offering ? 'offer' : !sealed ? (call === 'called' ? 'told' : 'seen')
        : call === 'open' || call === 'busy' ? 'ask' : 'fight';
    foot.dataset.now = now;
    nextButton.hidden = sendButton.hidden = now !== 'told' && now !== 'seen';
    friendNext.hidden = now !== 'answered';
    sendButton.querySelector('span').textContent = 'Ask a friend';
    fightButton.querySelector('span').textContent = state.result ? 'Fight again' : now === 'ask' ? 'Just watch' : 'Fight';
    paintMore(now);
}
// On whoever lost: the smallest number of them that wins this fight. One tap brings them, and the next loser may do the same.
function needed(side) {
    const [a, b] = [state.a, state.b].map((slug) => toModel(state.index.get(slug)));
    const wins = (count) => {
        const { na, nb, arena } = { ...state, [`n${side}`]: count };
        return model.outcome(model.compareGroups(a, b, na, nb, { arena }).probability) === (side === 'a' ? 'left' : 'right');
    };
    return fewest(wins, state[`n${side}`], MAX_COUNT); // 0: a fish on land never does
}
function paintMore(now) {
    const loser = (now === 'told' || now === 'seen') && { a: 'b', b: 'a' }[state.result];
    for (const side of ['a', 'b']) {
        const button = sides[side].querySelector('[data-more]');
        const key = side === loser ? matchupKey() : '';
        if (button.dataset.more === key) continue;
        button.dataset.more = key;
        const count = key && needed(side);
        button.hidden = !count;
        if (!count) continue;
        button.textContent = `Bring ${num(count)}`;
        button.setAttribute('aria-label', `Bring ${label(state.index.get(state[side]), count)} and fight again`);
        button.onclick = (event) => {
            event.stopPropagation(); // the stage under it opens the list of animals
            if (state.fighting) return;
            measure('bring_more');
            setCount(side, count);
            fight();
        };
    }
}
// Beside Fight again once the result is out: who to beat next. The winner is asked about before the loser.
const nextUp = () => import('./versus-next.js').then(({ paintNext }) => {
    const both = [state.a, state.b];
    if ((state.result || ending(...both.map((slug) => state.index.get(slug)))) === 'b') both.reverse();
    paintNext(root.querySelector('[data-next-daily]'), root.querySelector('[data-next-three]'), state.index, both);
}).catch(() => {});
function reveal() {
    root.classList.remove('is-sealed');
    nextUp();
    // Seen the odds (Show, or a fight without a call)? Then the result is known: no call.
    if (!challengeKey && callBox.dataset.state === 'open') {
        state.peeked = matchupKey();
        resetCall();
    }
    dress();
}
root.querySelector('[data-reveal-btn]').addEventListener('click', () => { sfx.flip(); reveal(); });
root.querySelector('[data-hide-chance]').addEventListener('click', () => { sfx.flip(); root.classList.add('is-sealed'); dress(); });

// ---------------------------------------------------------------- render

function paintCrowd(side, animal) {
    const count = side === 'a' ? state.na : state.nb;
    const node = sides[side];
    node.classList.toggle('long-count', count >= 1000);
    const art = node.querySelector('[data-f-art]');
    art.querySelectorAll('img.ghost').forEach((img) => img.remove());
    // The Human is a drawn figure, so there is only one of it.
    const spots = count > 1 && !animal?.h ? crowd(count) : null;
    const size = spots ? spots.length : 1;
    art.classList.toggle('mirror', mirrorArt(state[side], side));
    art.classList.toggle('horde', Boolean(spots));
    if (spots) {
        const [{ room: [wide, high, deep], span }] = spots;
        for (const [name, value] of Object.entries({ cw: `${wide}cqw`, ch: `${high}cqh`, deep, span })) art.style.setProperty(`--${name}`, value);
    }
    const main = art.querySelector('img:not(.ghost)');
    const stand = (img, { x, y, z, size: tall, late }) => { for (const [name, value] of Object.entries({ x, y, z, size: tall, late })) img.style.setProperty(`--${name}`, String(+value.toFixed(3))); };
    if (spots) stand(main, spots[0]);
    for (let index = size - 1; index >= 1; index -= 1) {
        const ghost = main.cloneNode();
        ghost.classList.add('ghost', `g${index}`);
        ghost.alt = '';
        ghost.removeAttribute('fetchpriority');
        if (spots) stand(ghost, spots[index]);
        art.insertBefore(ghost, main);
    }
    const badge = node.querySelector('[data-crowd]');
    // The name and the stepper already say how many. From a thousand on there is no room for that at the name.
    badge.hidden = count < 2 || (size > 1 && count < 1000);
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
    tier.className = `f-tier tier-badge tier-${tierClass}`;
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
    // An existing img can keep drawing its last decoded picture until the new
    // one arrives. Start with a fresh node before unmasking a linked fight.
    if (opening && !opening.hidden) img.replaceWith(img.cloneNode());
    node.querySelector('.hp').className = 'hp';
    node.querySelector('[data-hp]').style.width = '100%';
    node.classList.remove('ko', 'winner', 'rising', 'lunge', 'hit');
    paintCrowd(side, animal);
}

// Somebody new walks in from their side, once the picture is there: until then the last one would still be seen.
function walkIn(side) {
    const stage = sides[side].querySelector('[data-f-stage]');
    if (!stage.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    stage.style.opacity = 0;
    stage.querySelector('img:not(.ghost)').decode().catch(() => {}).then(() => {
        stage.style.opacity = '';
        stage.animate([{ opacity: 0, transform: `translateX(${side === 'a' ? -55 : 55}%)` }, { opacity: 1, transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.2, .8, .3, 1)' });
    });
}

function paintRow(row, va, vb, ta, tb, pa = va, pb = vb) {
    const left = row.querySelector('[data-va]');
    const right = row.querySelector('[data-vb]');
    left.textContent = ta;
    right.textContent = tb;
    left.className = va > vb ? 'lead' : '';
    right.className = vb > va ? 'lead' : '';
    glide(row.querySelector('[data-ba]'), pa);
    glide(row.querySelector('[data-bb]'), pb);
}

// The bars set off once the new animal is on the screen: all of them in the same moment would hold up its picture.
const waiting = new Map();
function glide(bar, value) {
    if (!waiting.size) requestAnimationFrame(() => setTimeout(() => {
        for (const [each, to] of waiting) each.style.setProperty('--v', String(to));
        waiting.clear();
    }));
    waiting.set(bar, value);
}

// The built pair already has its question. A custom link starts with the daily game, and its question comes
// once the fighters stand there. Never leave a stale link in place.
function paintBand(a, b) {
    if (bandPair[0] === a.s && bandPair[1] === b.s) return;
    men?.remove();
    bandPair = [a.s, b.s];
    const question = band.querySelector('b');
    band.href = '/extreme-diff';
    question.textContent = 'Name an animal that barely wins';
    const ask = () => import('./versus-next.js').then(({ matchupBand }) => {
        if (state.a !== a.s || state.b !== b.s) return;
        const { ask: text, href } = matchupBand(a, b);
        question.textContent = text;
        band.href = href;
    }).catch(() => {});
    if (opening && !opening.hidden) setTimeout(ask, 1000);
    else ask();
}

function paintMatchup() {
    const a = state.index.get(state.a);
    const b = state.index.get(state.b);
    if (!a || !b) return;
    if (challengeKey !== matchupKey()) {
        challengeKey = null;
        friendPick = null;
        replyPick = null;
        rematchReady = false;
    }
    if (state.sealedKey !== matchupKey()) {
        clearResultBanner();
        seal();
        state.result = null;
        offering = false;
        for (const side of ['a', 'b']) {
            sides[side].classList.remove('ko', 'winner', 'rising', 'draw');
            setHp(side, 100);
        }
        root.classList.remove('has-fought', 'left-ring');
        shareButton?.classList.remove('ready');
    }
    root.classList.toggle('in-water', state.arena === 'water');
    paintChallenge(a, b);
    const result = scoreFight(a, b);
    const oddsA = model.percent(result.margin);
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
    oa.style.setProperty('--p', `${oddsA}%`);
    ob.style.setProperty('--p', `${oddsB}%`);
    oa.textContent = `${oddsA}%`;
    ob.textContent = `${oddsB}%`;
    root.querySelector('[data-winner]').textContent = draw ? 'Draw' : label(winner, winnerSide === 'a' ? state.na : state.nb);
    root.querySelector('[data-strength]').textContent = strength;

    for (const [key, short] of STATS) {
        const va = Number(a[short]) || 0;
        const vb = Number(b[short]) || 0;
        paintRow(root.querySelector(`[data-stat="${key}"]`), va, vb, fmt(va), fmt(vb));
    }
    paintMeasurements(a, b);

    root.querySelector('[data-in-short]').textContent = inShort(...[a, b].map((animal) => ({ name: animal.n, weight: animal.w, speed: animal.v, ...Object.fromEntries(STATS.map(([key, short]) => [key, animal[short]])) })));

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
    if (math) math.innerHTML = mathHtml(result, { one: a.n, all: label(a, state.na), count: state.na }, { one: b.n, all: label(b, state.nb), count: state.nb }, edge);

    const verdict = root.querySelector('[data-verdict-text]');
    // The fight the page was built for: one against one, on neutral ground. Only a matchup page has a
    // written verdict of its own for it; the open Versus screen writes one for every fight.
    const ownPage = a.s === root.dataset.a && b.s === root.dataset.b && state.na === 1 && state.nb === 1 && !elsewhere;
    const ownMatchup = ownPage && builtVerdict.trim() !== '';
    // The question under the fight screen is about one of the page's own two.
    document.querySelector('.vs-under')?.toggleAttribute('hidden', !ownPage);
    document.querySelector('[data-many]')?.toggleAttribute('hidden', a.s !== root.dataset.a || b.s !== root.dataset.b);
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
    const params = matchupParams(state, { challenge: Boolean(challengeKey), pick: friendPick });
    // A matchup page keeps its own address until the matchup changes.
    if ((location.pathname === '/compare' || !ownPage) && location.search !== `?${params}`) history.replaceState(null, '', `/compare?${params}`);
    // While the page shows its own matchup it keeps the title it was built with (the one written for search results).
    document.title = ownPage ? builtTitle : `${label(a, state.na)} vs ${label(b, state.nb)}: Who Would Win? | Animal Battle Stats`;
    paintBand(a, b);
    loadFanVotes(a, b);
    document.dispatchEvent(new CustomEvent('abs:matchup'));
}

// ---------------------------------------------------------------- arena

// Neutral ground is the fight the site scores. Land and deep water are a what-if.
root.querySelectorAll('[data-arena]').forEach((button) => button.addEventListener('click', () => {
    if (state.fighting || state.arena === button.dataset.arena) return;
    state.arena = button.dataset.arena;
    prepareRematch();
    sfx.select();
    paintMatchup();
}));

// ---------------------------------------------------------------- counts

function setCount(side, value) {
    const count = Math.max(1, Math.min(MAX_COUNT, Math.floor(Number(value) || 1)));
    if (state[`n${side}`] === count) { paintCrowd(side, state.index.get(state[side])); return; }
    state[`n${side}`] = count;
    prepareRematch();
    paintCrowd(side, state.index.get(state[side]));
    paintMatchup();
}

if (men) {
    const countVisit = (name) => {
        COUNTED.add(name);
        const key = 'abs:' + name;
        try {
            if (sessionStorage.getItem(key)) return;
            sessionStorage.setItem(key, '1');
        } catch { /* Once on this page when storage is blocked. */ }
        measure(name);
    };
    countVisit('men_seen');
    men.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button || state.fighting || callBox.dataset.state === 'busy') return;
        countVisit('men_pick');
        setCount('a', button.value);
        fight();
    });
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
// A phone shows this many at first, and gets the rest once they are on the screen.
const firstCards = 18;
const phone = matchMedia('(pointer: coarse)').matches;
let matches = [];
let shown = 0;
let filled = 0;
function moreCards(count = batchSize) {
    grid.querySelector('[data-pk-more]')?.remove();
    const batch = matches.slice(shown, shown + count);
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
// Other names ("killer whale") and typing mistakes, fetched when the picker opens.
let names = null;
const learnNames = () => { names ||= import('../lib/animal-names.mjs').then((module) => { names = module; if (search.value) filterCards(); }).catch(() => { names = null; }); };
function filterCards() {
    const needle = search.value.trim().toLowerCase();
    matches = roster.filter((animal) => animal.n.toLowerCase().includes(needle));
    if (needle || alphabetical.getAttribute('aria-pressed') === 'true') {
        const prefix = (animal) => Number(animal.n.toLowerCase().startsWith(needle));
        matches.sort((a, b) => prefix(b) - prefix(a) || a.n.localeCompare(b.n, 'en'));
    }
    if (needle && names?.meant) matches = names.meant(roster, needle, () => matches);
    shown = 0;
    grid.replaceChildren();
    grid.scrollTop = 0;
    moreCards(phone ? firstCards : batchSize);
    const now = ++filled;
    if (phone) requestAnimationFrame(() => setTimeout(() => { if (now === filled && shown === firstCards) moreCards(batchSize - firstCards); }));
    if (!matches.length) grid.innerHTML = '<p role="status">No matching animals</p>';
}
grid.addEventListener('scroll', () => {
    if (shown < matches.length && grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 240) moreCards();
}, { passive: true });

const pickerWindow = overPage(picker);

function openPicker(side) {
    if (state.fighting) return;
    state.picking = side;
    root.querySelector('[data-picker-title]').textContent = `Fighter ${side === 'a' ? '1' : '2'}`;
    search.value = '';
    learnNames();
    filterCards();
    sfx.whoosh();
    pickerWindow.show();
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
    walkIn(state.picking);
    sfx.flip();
    pickerWindow.close();
    paintMatchup();
}

root.querySelectorAll('[data-pick]').forEach((button) => button.addEventListener('click', () => openPicker(button.dataset.pick)));
// While the question is open a tap on an animal is the answer, in a friend's round too. Otherwise it opens the list for that side.
for (const side of ['a', 'b']) sides[side].querySelector('[data-f-stage]').addEventListener('click', () => {
    if (state.fighting) return;
    const answer = { ask: 'vote', friend: 'friend' }[foot.dataset.now];
    if (answer) root.querySelector(`[data-${answer}-side=${side}]`).click();
    else openPicker(side);
});
root.querySelector('[data-pk-close]').addEventListener('click', () => pickerWindow.close());
grid.addEventListener('click', (event) => {
    if (event.target.closest('[data-pk-more]')) { moreCards(); return; }
    const card = event.target.closest('[data-pk-slug]');
    if (card) choose(card.dataset.pkSlug);
});
let filtering = 0;
search.addEventListener('input', () => { cancelAnimationFrame(filtering); filtering = afterPicture(filterCards); }); // the letter shows first
search.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    cancelAnimationFrame(filtering);
    filterCards();
    const first = grid.querySelector('.pk-card:not([hidden])');
    if (first) choose(first.dataset.pkSlug);
});

// ---------------------------------------------------------------- call it

// Calling fights is always the day's first quest (lib/economy.js).
function paintGoal(quest) {
    if (!quest) return;
    goalBox.hidden = false;
    root.querySelector('[data-pick-label]').textContent = quest.claimed ? 'Today’s call quest is done ✓'
        : quest.done ? `Quest done. Claim your ${quest.coins} BP`
            : `Quest: ${quest.progress} of ${quest.goal} calls for ${quest.coins} BP`;
}
for (const button of root.querySelectorAll('[data-pick-next], [data-keep-next], [data-friend-next]')) button.addEventListener('click', nextMatchup);

function currentRun() {
    if (window.ABS_USER) return window.ABS_USER.economy?.callStreak || 0;
    if (!window.ABS_AUTH) return 0;
    try {
        const { streak, best, right, calls, pairs, day } = JSON.parse(localStorage.getItem('abs-calls'));
        if ([streak, best, right, calls, day].every(Number.isSafeInteger) && streak > 0 && streak <= best && best <= right && right <= calls && Array.isArray(pairs)) return streak;
    } catch { /* no device record */ }
    return 0;
}

function paintStreak(streak = currentRun()) {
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
    paintGoal(window.ABS_USER?.economy?.callQuest);
    if (!window.ABS_USER) goalBox.hidden = true;
    callBox.dataset.state = crowd || elsewhere || draw || peeked ? 'off' : 'open';
    callBox.querySelectorAll('[data-vote-side]').forEach((button) => button.classList.remove('picked', 'right', 'wrong'));
    callNote.textContent = crowd ? 'Calls are for one animal against one animal. Fight to see who wins.'
        : elsewhere ? 'Calls are for neutral ground. Fight to see who wins here.'
        : draw ? 'Dead even: this one ends in a draw, so there is no winner to call.'
            : peeked ? 'You have seen how this one ends, so it can\'t be called. Pick another matchup to call.'
                : window.ABS_USER ? `${CALL_NOTE} You get that animal’s card either way.` : CALL_NOTE;
    paintStreak();
    dress();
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
    if (earlier) {
        callNote.innerHTML = `You called <b>${escapeHtml(call.votedFor)}</b> today and <b>${escapeHtml(call.winner)}</b> won. Call another matchup, or this one again tomorrow.`;
    }
    paintGoal(reward?.economy?.callQuest || window.ABS_USER?.economy?.callQuest);
    paintStreak(reward?.call?.streak);
    dress();
}

let fanRequest = 0;
async function loadFanVotes(a, b) {
    const request = ++fanRequest;
    state.fan = null;
    // Friend rounds are local. A prior account vote would reveal the answer.
    if (challengeKey) return;
    const paBox = root.querySelector('[data-fan-pa]');
    const pbBox = root.querySelector('[data-fan-pb]');
    paBox.textContent = '';
    pbBox.textContent = '';
    resetCall();
    if (!window.ABS_AUTH || a.h || b.h || state.na > 1 || state.nb > 1) return;
    try {
        const response = await fetch(`/api/battles?action=matchup_votes&animal1=${encodeURIComponent(a.n)}&animal2=${encodeURIComponent(b.n)}`, {
            credentials: 'same-origin',
            headers: { 'X-Clock': String(new Date().getTimezoneOffset()), Accept: 'application/json', ...(window.ABS_TOKEN ? { Authorization: `Bearer ${window.ABS_TOKEN}` } : {}) }
        });
        const body = await response.json();
        if (request !== fanRequest || !body.success || state.a !== a.s || state.b !== b.s || state.na > 1 || state.nb > 1) return;
        state.fan = body.data;
        if (body.data.totalVotes > 0) {
            paBox.textContent = `${body.data.animal1Percentage}% of fans`;
            pbBox.textContent = `${body.data.animal2Percentage}% of fans`;
        }
        // (not over a call that is being made right now)
        if (body.myCall && !['busy', 'called'].includes(callBox.dataset.state)) paintCall(body.myCall, a, null, true);
    } catch { /* fan votes are optional */ }
}

let early = false; // a tap from before the page knew who this is
let keep;
const keeping = () => (keep ||= import('./versus-call.js').then(({ makeCalls }) => makeCalls({
    box: keepBox, note: callNote, sign: callStreak, onOffer(open) { offering = open; dress(); }
})).catch(() => { keep = null; }));

async function callFight(button) {
    const a = state.index.get(state.a);
    const b = state.index.get(state.b);
    if (!a || !b || challengeKey || state.fighting || early || callBox.dataset.state !== 'open') return;
    const votedFor = button.dataset.voteSide === 'a' ? a.n : b.n;
    const fan = state.fan;
    if (!window.ABS_AUTH) {
        // A player's call must count, so it waits. If the matchup or its answer has shown up meanwhile, there is no call.
        const key = matchupKey();
        early = true;
        button.classList.add('picked');
        await new Promise((resolve) => { for (const name of ['abs:user', 'abs:guest']) document.addEventListener(name, resolve, { once: true }); });
        early = false;
        if (matchupKey() !== key || state.fighting || callBox.dataset.state !== 'open') return;
    }
    const player = window.ABS_USER?.username;
    const key = matchupKey();
    const changed = () => player !== window.ABS_USER?.username || key !== matchupKey();
    const side = button.dataset.voteSide;
    const spot = button.getBoundingClientRect();
    const keys = document.activeElement === button;
    callBox.dataset.state = 'busy';
    button.classList.add('picked');
    sfx.select();
    const ready = keeping();
    let body, kept;
    if (player) {
        body = await ready.then((calls) => calls?.send(a.n, b.n, votedFor)) || {};
        if (changed()) return;
        if (!body.success) {
            sfx.error();
            toast(body.error || 'That call did not go through. Try again soon.');
            resetCall();
            return;
        }
        if (!body.call) { loadFanVotes(a, b); return; }
        if (body.duplicate) { paintCall(body.call, a, null, true); return; }
        callNote.innerHTML = `You picked <b>${escapeHtml(votedFor)}</b>. Here it comes…`;
    } else {
        // A guest's fight starts at once, and the pick is written down while it runs.
        const winner = (ending(a, b) === 'a' ? a : b).n;
        body = { call: { votedFor, winner, correct: votedFor === winner } };
        kept = ready.then((calls) => calls?.guest(a.n, b.n, votedFor, winner));
    }
    await fight(body.call.winner === a.n ? 'a' : 'b');
    body = await kept || body;
    const calls = await ready;
    if (changed()) return;
    paintCall(body.call, a, body.reward);
    if (calls) calls.finish(body, fan, side, spot);
    else callNote.textContent = `${body.call.correct ? 'You called it! ' : ''}${body.call.winner} won.`;
    if (!player && keys) (offering ? keepBox.querySelector('[data-keep-sum]') : callNote).focus({ preventScroll: true });
}

root.querySelectorAll('[data-vote-side]').forEach((button) => button.addEventListener('click', () => callFight(button)));
function onSession() {
    offering = false;
    paintGoal(window.ABS_USER?.economy?.callQuest);
    paintStreak();
    const a = state.index.get(state.a);
    const b = state.index.get(state.b);
    if (a && b) loadFanVotes(a, b);
}
document.addEventListener('abs:user', onSession);
document.addEventListener('abs:guest', onSession);
// The picks from before the account have been paid (site.js): the screen says so itself. That can be before the animals
// are here, and the first look at a matchup clears the foot of the screen, so it waits for them.
let started;
const onScreen = new Promise((resolve) => { started = resolve; });
document.addEventListener('abs:picks', (event) => {
    if (state.fighting || challengeKey || callBox.dataset.state === 'busy') return;
    event.preventDefault();
    Promise.all([keeping(), onScreen]).then(([kept]) => { if (window.ABS_USER && !challengeKey) kept?.arrived(event.detail); });
    onSession(); // one of them may be the fight on screen
});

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
const countBoxes = root.querySelectorAll('[data-count-box]');
let resultBannerTimer;

function clearResultBanner() {
    clearTimeout(resultBannerTimer);
    announcer.replaceChildren();
}

// On a phone the fight takes the room between the header and the buttons, and it is seen from wherever somebody taps.
const stacked = matchMedia('(max-width: 900px) and (min-height: 480px)');
const inRing = root.querySelectorAll('.ring, [data-f-stage]');
function fitRing() {
    const room = stacked.matches && state.fighting ? Math.round(foot.getBoundingClientRect().top - root.getBoundingClientRect().top) : 0;
    root.classList.toggle('in-ring', room >= 240);
    // Given to these three only: on the whole screen it would pass down to everything, and a slow phone would restyle it all.
    if (room >= 240) for (const part of inRing) part.style.setProperty('--ring', `${room}px`);
}
const footSize = new ResizeObserver(fitRing); // the buttons of the last fight go away, and the room grows
function ring(open) {
    if (open && stacked.matches) root.scrollIntoView({ block: 'start', behavior: 'instant' });
    root.classList.toggle('left-ring', !open && root.classList.contains('in-ring'));
    fitRing();
    if (open) footSize.observe(foot); else footSize.disconnect();
}
addEventListener('resize', () => { if (state.fighting) fitRing(); });

function setFighting(active) {
    state.fighting = active;
    root.classList.toggle('is-fighting', active);
    ring(active);
    fightButton.disabled = active;
    for (const box of countBoxes) box.inert = active;
    root[active ? 'addEventListener' : 'removeEventListener']('touchmove', holdStill, { passive: false });
    if (!active) setSpeed(false);
}

function setSpeed(fast) {
    const speed = fast && state.fighting ? FAST : 1;
    if (state.speed === speed) return;
    state.speed = speed;
    root.classList.toggle('is-fast', speed > 1);
}
root.addEventListener('pointerdown', (event) => {
    if (!state.fighting || event.button > 0) return;
    setSpeed(true);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) document.addEventListener(type, () => setSpeed(false));
for (const type of ['contextmenu', 'selectstart']) root.addEventListener(type, (event) => { if (state.fighting) event.preventDefault(); });
// Holding a finger on the fight speeds it up, and must not scroll the page.
const holdStill = (event) => { if (event.cancelable) event.preventDefault(); };
const typing = (target) => target?.closest?.('input, textarea, select, [contenteditable="true"]');
document.addEventListener('keydown', (event) => {
    if (!state.fighting || ![' ', 'Enter'].includes(event.key) || typing(event.target) || event.target.closest?.('[data-units]')) return;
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
    men?.remove();
    clearResultBanner();
    setFighting(true);
    nextUp();
    trackFight(label(a, state.na), label(b, state.nb));
    if (challengeKey) {
        rematchReady = false;
        measure('challenge_play');
    }
    measure('matchup_play', { matchup_type: state.na > 1 || state.nb > 1 ? 'group' : a.h || b.h ? 'human' : 'duel', arena: state.arena });
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const beat = reduced ? 250 : 520;
    const hp = { a: 100, b: 100 };
    for (const side of ['a', 'b']) { setHp(side, 100); sides[side].classList.remove('ko', 'winner', 'rising', 'draw'); }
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
        announcer.innerHTML = '<span class="big">Draw!<br><small style="font-size:.4em">Dead even on the stats</small></span>';
    } else {
        setHp(plan.loser, 0);
        sides[plan.loser].classList.add('ko');
        sfx.ko();
        shake(root, 1.6);
        const count = say('<span class="big">K.O.!</span>', reduced ? 300 : 1000);
        await fightWait(reduced ? 0 : 420);
        sides[plan.winner].classList.add('rising'); // while the loser is still going down, and on a phone still big
        await count;
        sides[plan.winner].classList.replace('rising', 'winner'); // from here on the result is out
        const winnerCount = plan.winner === 'a' ? state.na : state.nb;
        const winnerName = label(plan.winner === 'a' ? a : b, winnerCount);
        sfx.win();
        announcer.innerHTML = `<span class="big">${escapeHtml(winnerName)} win${winnerCount > 1 ? '' : 's'}</span>`;
    }
    // Settle the round in the same frame as the announcement. Only the
    // banner lingers, and editing or replaying cancels its dismissal.
    state.result = plan.draw ? 'draw' : plan.winner;
    reveal();
    setFighting(false);
    root.classList.add('has-fought');
    dress();
    if (challengeKey) paintChallenge(a, b);
    shareButton?.classList.add('ready');
    resultBannerTimer = setTimeout(clearResultBanner, reduced ? 600 : 1800);
}

// ---------------------------------------------------------------- random matchup

function randomMatchup() {
    if (state.fighting) return;
    const pool = [...state.index.values()].filter((animal) => !animal.h);
    if (pool.length < 2) return;
    const first = pool[Math.floor(Math.random() * pool.length)];
    let second = first;
    while (second.s === first.s) second = pool[Math.floor(Math.random() * pool.length)];
    showPair(first, second);
}

function showPair(first, second) {
    state.a = first.s;
    state.b = second.s;
    state.na = 1;
    state.nb = 1;
    paintFighter('a', first);
    paintFighter('b', second);
    walkIn('a');
    walkIn('b');
    sfx.whoosh();
    paintMatchup();
}
root.querySelector('[data-random]')?.addEventListener('click', randomMatchup);

// After a fight: another one that is worth calling.
async function nextMatchup() {
    if (state.fighting) return;
    const { nextPair } = await import('./versus-next.js').catch(() => ({}));
    const pair = nextPair?.(state.index, [state.a, state.b]);
    if (state.fighting) return;
    if (pair) showPair(...pair);
    else randomMatchup();
}

// ---------------------------------------------------------------- share the face-off

let challengeKey = null;
let friendPick = null;
let replyPick = null;
let rematchReady = false;
const friendBox = root.querySelector('[data-friend-round]');
const friendNote = root.querySelector('[data-challenge-note]');
const replyButton = friendBox.querySelector('[data-reply]');
const includePick = friendBox.querySelector('[data-include-pick]');
let copiedTimer;

function replyLabel() {
    const action = navigator.share ? 'Share' : 'Copy';
    return `${action} ${!state.result ? 'rematch' : replyPick ? 'my pick' : 'without a pick'}`;
}

// Same opponents, different conditions. Neither pick belongs to the new round.
function prepareRematch() {
    if (!challengeKey) return;
    challengeKey = matchupKey();
    friendPick = replyPick = null;
    if (!rematchReady) measure('challenge_rematch');
    rematchReady = true;
}

function paintChallenge(a, b) {
    clearTimeout(copiedTimer);
    friendNote.hidden = !challengeKey;
    friendBox.hidden = !challengeKey;
    root.classList.toggle('friend-round', !!challengeKey);
    root.classList.toggle('rematch-ready', rematchReady && !state.result);
    // Fight gives the answer away, so a friend's question comes first.
    root.classList.toggle('pick-first', !!challengeKey && !rematchReady && !state.result);
    dress();
    if (!challengeKey) return;
    const names = { a: label(a, state.na), b: label(b, state.nb) };
    const answer = state.result;
    if (!answer) {
        friendNote.textContent = friendPick ? `Your friend picked ${names[friendPick]}. Who wins?`
            : rematchReady ? 'New matchup. Send it or pick a winner.' : 'Friend challenge · Who wins?';
    } else if (answer === 'draw') friendNote.textContent = 'Draw! Neither side wins.';
    else if (!friendPick) friendNote.textContent = `${replyPick === answer ? 'You called it! ' : ''}${names[answer]} won.`;
    else if (!replyPick) friendNote.textContent = `${names[answer]} won. Your friend ${answer === friendPick ? 'was right' : 'missed it'}.`;
    else if (replyPick === friendPick) friendNote.textContent = `You both picked ${names[friendPick]}. You were both ${answer === friendPick ? 'right' : 'wrong'}!`;
    else friendNote.textContent = `${answer === replyPick ? 'You called it!' : 'Your friend was right.'} ${names[answer]} won.`;
    for (const btn of friendBox.querySelectorAll('[data-friend-side]')) {
        const side = btn.dataset.friendSide;
        btn.textContent = names[side];
        btn.setAttribute('aria-label', `Pick ${names[side]} and start the fight`);
        btn.classList.toggle('picked', replyPick === side);
        btn.hidden = !!answer;
    }
    replyButton.hidden = !answer && !rematchReady;
    replyButton.textContent = replyLabel();
    includePick.hidden = !answer || !!replyPick;
    includePick.textContent = navigator.share ? 'Share with a pick' : 'Copy with a pick';
    const change = friendBox.querySelector('[data-add-one]');
    change.hidden = !answer;
    if (!answer) return;
    // Add one to the losing team. At the cap, take one off the other team if possible.
    let side = answer === 'draw' ? replyPick || 'a' : answer === 'a' ? 'b' : 'a';
    const capped = state['n' + side] === MAX_COUNT;
    const other = side === 'a' ? 'b' : 'a';
    if (capped && state['n' + other] > 1) side = other;
    const next = state['n' + side] + (capped ? -1 : 1);
    change.textContent = 'Try ' + label(side === 'a' ? a : b, next);
    change.onclick = () => {
        if (state.fighting) return;
        setCount(side, next);
        replyButton.focus({ preventScroll: true });
    };
}

function challengeUrl(pick) {
    return `${location.origin}/vs?${matchupParams(state, { challenge: true, pick })}`; // (edge/worker.mjs: both animals show in the chat it's sent to)
}

async function sendChallenge(pick, streak = 0) {
    if (state.fighting || replyButton.disabled) return;
    const intro = streak >= 3 ? `I called ${streak} fights in a row. Who wins this one?` : '';
    if (intro) pick = null; // The streak would give away which side won.
    const url = challengeUrl(pick);
    const copy = intro ? `${intro} ${url}` : url;
    const teams = `${label(state.index.get(state.a), state.na)} vs ${label(state.index.get(state.b), state.nb)}`;
    const arena = { land: ' on land', water: ' in deep water' }[state.arena] || '';
    const mine = pick && label(state.index.get(state[pick]), state[`n${pick}`]);
    replyButton.disabled = true;
    try {
        if (navigator.share) {
            try {
                await navigator.share({ title: teams, text: intro ? `${intro} ${teams}${arena}.` : mine ? `${teams}${arena}: I say ${mine}. Who do you pick?` : `${teams}${arena}. Who wins?`, url });
                measure('share', { method: 'native', content_type: 'matchup', format: 'challenge' });
                return 'shared';
            } catch (error) {
                if (error.name === 'AbortError') return;
            }
        }
        await navigator.clipboard.writeText(copy);
        measure('challenge_copy', { with_pick: Boolean(pick) });
        return 'copied';
    } catch {
        window.prompt('Copy your challenge link', copy);
    } finally {
        replyButton.disabled = false;
    }
}

replyButton.addEventListener('click', async () => {
    const url = challengeUrl(replyPick);
    const status = await sendChallenge(replyPick);
    if (status !== 'copied' || !challengeKey || challengeUrl(replyPick) !== url) return;
    clearTimeout(copiedTimer);
    replyButton.textContent = state.result && !replyPick ? 'Copied without a pick' : 'Link copied ✓';
    copiedTimer = setTimeout(() => { replyButton.textContent = replyLabel(); }, 1800);
});

// The question goes out with what was called here, if anything was.
sendButton.addEventListener('click', async () => {
    if (state.fighting) return;
    sfx.select();
    const key = matchupKey();
    const status = await sendChallenge(callBox.querySelector('[data-vote-side].picked')?.dataset.voteSide, currentRun());
    if (status !== 'copied' || sendButton.hidden || key !== matchupKey()) return;
    clearTimeout(copiedTimer);
    const words = sendButton.querySelector('span');
    words.textContent = 'Link copied';
    copiedTimer = setTimeout(() => { words.textContent = 'Ask a friend'; }, 1800);
});

includePick.addEventListener('click', async () => {
    if (state.fighting || includePick.disabled) return;
    const snapshot = matchupKey();
    const current = () => challengeKey && state.result && !state.fighting && !replyPick && snapshot === matchupKey();
    includePick.disabled = true;
    try {
        const { pickChallengeSide } = await import('./share-card.js');
        if (!current()) return;
        const names = ['a', 'b'].map(side => label(state.index.get(state[side]), state['n' + side]));
        // This selection belongs only to the outgoing link, never to the played round.
        includePick.disabled = false;
        includePick.focus({ preventScroll: true });
        pickChallengeSide(names, side => current() && sendChallenge(side));
    } catch { toast('Could not open sharing. Check your connection.'); }
    finally { includePick.disabled = false; }
});
friendBox.querySelectorAll('[data-friend-side]').forEach((btn) => btn.addEventListener('click', async () => {
    if (!challengeKey || state.fighting || state.result) return;
    replyPick = btn.dataset.friendSide;
    btn.classList.add('picked');
    friendNote.textContent = `You picked ${btn.textContent}.`;
    measure('challenge_response');
    // One against one on neutral ground it is a call like any other: a player's pays right away, a guest's waits for an account.
    const [a, b] = [state.a, state.b].map((slug) => state.index.get(slug));
    const votedFor = (replyPick === 'a' ? a : b).n;
    const end = ending(a, b);
    const counts = window.ABS_AUTH && !a.h && !b.h && state.na === 1 && state.nb === 1 && state.arena === 'neutral' && end !== 'draw';
    const player = window.ABS_USER?.username;
    const spot = btn.getBoundingClientRect();
    const answer = counts ? keeping().then(async (calls) => {
        const body = await (player ? calls?.send(a.n, b.n, votedFor) : calls?.guest(a.n, b.n, votedFor, (end === 'a' ? a : b).n));
        return body?.call && !body.duplicate ? { calls, body } : null;
    }) : null;
    await fight();
    const { calls, body } = await answer || {};
    if (calls && player === window.ABS_USER?.username) calls.paid(body, spot);
}));

// Always share the playable query. A one-on-one reference page can give
// away the winner in its title, description and image before the click.
shareButton?.addEventListener('click', async () => {
    const a = state.index.get(state.a);
    const b = state.index.get(state.b);
    if (!a || !b || state.fighting) return;
    sfx.select();
    const la = label(a, state.na);
    const lb = label(b, state.nb);
    const snapshot = matchupKey();
    // A guest can share their pick, never the answer. Keep result cards for ordinary Compare.
    const revealed = !challengeKey && !root.classList.contains('is-sealed');
    const result = revealed ? state.result : null;
    const url = challengeKey ? challengeUrl(replyPick || friendPick) : `${location.origin}/vs?${matchupParams(state)}`;
    // The preview asks friends to pick a winner. Only a challenge lets a guest
    // do that: on an ordinary fight the same tap asks them to log in.
    const playUrl = challengeKey ? url : challengeUrl();
    const winner = result && result !== 'draw' ? label(result === 'a' ? a : b, result === 'a' ? state.na : state.nb) : null;
    try {
        const [{ shareMatchup }, { cardFromIndex }] = await Promise.all([import('./share-card.js'), import('./abs-card.js')]);
        if (snapshot !== matchupKey() || state.fighting) return;
        const total = state.index.size - 1;
        shareMatchup({
            a: cardFromIndex(a, total),
            b: cardFromIndex(b, total),
            na: state.na,
            nb: state.nb,
            labels: [la, lb],
            odds: revealed ? model.percent(scoreFight(a, b).margin) : null,
            result,
            url,
            playUrl,
            preview: cardPath(state),
            text: result === 'draw' ? `${la} vs ${lb} ended in a draw: dead even on the stats. Who would you pick?` : result ? `${winner} won the fight. Who would you pick?` : `Who would win: ${la} or ${lb}? Make your call:`,
            challengeUrl: challengeUrl(),
            name: `${la} vs ${lb}`
        });
    } catch { toast('Could not open sharing. Check your connection.'); }
});

// ---------------------------------------------------------------- wiring

const HEAVY = ['vote-side', 'friend-side', 'fight', 'reveal-btn', 'hide-chance', 'more', 'f-stage', 'pick', 'pick-next', 'keep-next', 'friend-next', 'add-one', 'arena', 'count-step', 'random',
    'ctab', 'pk-slug', 'pk-shuffle', 'pk-alpha', 'pk-more', 'pk-close'].map((name) => `[data-${name}]`).join();
for (const box of [root, picker]) answerFirst(box, HEAVY);

fightButton.addEventListener('click', () => { if (callBox.dataset.state !== 'busy') fight(); });
// Playing the underdog gives away the winner, just like tapping Show.
root.addEventListener('many:peek', async () => {
    await onScreen;
    if (!state.fighting && root.classList.contains('is-sealed')) reveal();
});
root.addEventListener('many:watch', async ({ detail: { na, nb } }) => {
    await onScreen;
    if (state.fighting || callBox.dataset.state === 'busy') return;
    state.na = na;
    state.nb = nb;
    for (const side of ['a', 'b']) paintCrowd(side, state.index.get(state[side]));
    paintMatchup();
    root.scrollIntoView({ block: 'start', behavior: 'instant' });
    fight();
});
root.querySelectorAll('[data-ctab]').forEach((tab) => tab.addEventListener('click', () => {
    root.querySelectorAll('[data-ctab]').forEach((other) => other.setAttribute('aria-selected', String(other === tab)));
    root.querySelectorAll('[data-cpane]').forEach((pane) => { pane.hidden = pane.dataset.cpane !== tab.dataset.ctab; });
    foot.toggleAttribute('data-reading', tab.dataset.ctab !== 'tape');
    if (tab.dataset.ctab === 'talk') mountTalk();
    // On a phone the pane would start under the buttons at the bottom, as if nothing had happened: the tabs go up to the header.
    if (stacked.matches) tab.closest('.c-tabs').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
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

function startupError(invalid) {
    if (!opening || opening.hidden) return;
    opening.querySelector('span').textContent = invalid ? 'This matchup link is invalid.' : 'Could not load the fighters.';
    const link = opening.querySelector('a');
    if (invalid) {
        link.href = '/compare';
        link.textContent = 'Choose a matchup';
    }
    link.hidden = false;
}

// The animals didn't come: the next tap asks for them again.
function missing() {
    if (takeEarly(root)) toast('Could not load the animals. Check your connection, then tap again.');
    document.addEventListener('click', start, { once: true, capture: true });
}

// From the home page's "who wins?": the pick came along with the link (/compare/coyote-vs-bobcat#coyote), so the fight starts
// right away. Only once: the address forgets it.
function startPicked(hash) {
    if (hash === '#watch-fight' && !challengeKey) {
        history.replaceState(history.state, '', location.pathname + location.search);
        return fight();
    }
    const side = ['a', 'b'].find((each) => hash === `#${state[each]}`);
    if (!side || challengeKey) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    if (callBox.dataset.state === 'open') root.querySelector(`[data-vote-side=${side}]`).click();
    else fight();
}

const start = () => loadAnimalIndex().then((list) => {
    if (!list.length) { missing(); return startupError(false); }
    state.index = new Map([[HUMAN.s, HUMAN], ...list.map((animal) => [animal.s, animal])]);
    shuffleRoster();
    if (pickerWindow.open) filterCards();
    grid.removeAttribute('aria-busy');
    const params = new URLSearchParams(location.search);
    const wantA = params.get('a') || params.get('animal');
    if (opening && (params.has('challenge') || params.has('b'))) {
        // Use exactly the preview's bounds and roster rules, including duplicate fields.
        const round = readMatchup(params, state.index);
        if (!round) return startupError(true);
        const { pick, ...matchup } = round;
        Object.assign(state, matchup);
        if (params.has('challenge')) {
            challengeKey = matchupKey();
            friendPick = pick;
            measure('challenge_open');
        }
    } else {
        state.na = Math.max(1, Math.min(MAX_COUNT, Math.floor(Number(params.get('na')) || 1)));
        state.nb = Math.max(1, Math.min(MAX_COUNT, Math.floor(Number(params.get('nb')) || 1)));
        const arena = params.get('arena');
        state.arena = Object.hasOwn(model.ARENAS, arena) ? arena : 'neutral';
        if (opening && (params.has('a') || params.has('animal'))) {
            if (!state.index.has(wantA)) return startupError(true);
            // A single animal from a profile still gets its closest rival.
            state.a = wantA;
            const me = state.index.get(wantA);
            const rival = list.filter((animal) => animal.s !== wantA).sort((x, y) => Math.abs(x.p - me.p) - Math.abs(y.p - me.p))[0];
            state.b = rival.s;
        }
    }
    if (location.pathname === '/compare' && params.has('random') && !wantA) { randomMatchup(); started(); return answerEarly(root); }
    // Painting a group replaces the page address, including the one-shot pick.
    const hash = location.hash;
    paintFighter('a', state.index.get(state.a));
    paintFighter('b', state.index.get(state.b));
    paintMatchup();
    started();
    answerEarly(root);
    startPicked(hash);
}).catch(error => {
    startupError(false);
    console.error('Could not start matchup', error);
    answerEarly(root);
});
start();
