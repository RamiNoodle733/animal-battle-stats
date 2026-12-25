// The Animal Ladder (/animal-ladder, components/AnimalLadder.astro): from the ladybug to the elephant, every animal has to beat the last
// one, for a minute. The rules are in lib/ladder.mjs, the picture in ladder-stage.js, the box to type in is the daily game's.
import engineModule from '../../../js/battle-engine.js';
import names from '../../../data/known-animals.json';
import list from '../../../data/ladder-animals.json';
import { plain, singles } from '../lib/animal-names.mjs';
import { BACK, HELP, SECONDS, START, WRONG, above, between, canClimb, heightOf, helper, inGame, kindOf, meet, meetFirst, newSave, notYet, pack, seenOf, some, stepName, together, unpack } from '../lib/ladder.mjs';
import { picture } from '../lib/size-html.mjs';
import { makePicker } from './extreme-diff-picker.js';
import { makeLadderPay } from './ladder-pay.js';
import { makeLadderStage } from './ladder-stage.js';
import { still } from './animal-arrives.js';
import { toModel } from './fighter.js';
import { afterPicture } from './answer-first.js';
import { loadAnimalIndex, escapeHtml as esc } from './site.js';
import { measure } from './analytics.js';
import { sfx } from './sfx.js';

const engine = engineModule || globalThis.ABSBattleEngine;
const root = document.querySelector('[data-ladder]');
const $ = (selector) => root.querySelector(selector);
const stage = makeLadderStage($('[data-stage]'), { still: still.matches });
const nf = (value) => value.toLocaleString('en-US');
const a = (name) => `${/^(?!eu)[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
const many = (count) => `${nf(count)} ${count === 1 ? 'animal' : 'animals'}`;
const listed = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

let animals = new Map(); // slug -> the compact animal (/data/animals-lite.json), everybody
let figures = new Map(); // slug -> how big its photo is (/data/animal-sizes.json)
let models = new Map(); // slug -> what the battle engine reads, everybody who can climb
let known = new Set();
let climbers = new Set(); // everybody above the ladybug
let start = START;
let friend = null; // the ladder in the address: the animals somebody else climbed
let chain = []; // the animals after the first one
let steps = []; // for each of them: who it went past, and whether it was a hint
let began = 0; // when the clock started, or 0
let extra = 0; // seconds that wrong ones and hints have cost, less the ones that came back
let wrong = 0;
let held = null; // the seconds that were left at the top
let told = new Set(); // kinds and missing animals that were typed already
let timer = 0;

const last = () => chain.at(-1) || start;
const used = () => [start, ...chain];
const left = () => held ?? (began ? SECONDS + extra - (performance.now() - began) / 1000 : SECONDS);
const nameOf = (slug) => animals.get(slug).n;
const metIn = (seen) => seenOf(seen, list).filter((slug) => climbers.has(slug)).length;

/* ---------------------------------------------------------------- what this device knows */

const KEY = 'abs-ladder';
let inHand = null; // for a browser that keeps nothing
function kept() {
    if (inHand) return inHand;
    try { return { ...newSave(), ...JSON.parse(globalThis.localStorage.getItem(KEY)) }; } catch { return newSave(); }
}
function keep(save) {
    inHand = save;
    try { globalThis.localStorage.setItem(KEY, JSON.stringify(save)); inHand = null; } catch { /* storage is blocked */ }
}
// An account knows more than this device: take over what it has.
const pay = makeLadderPay({ root, still: still.matches, learn(theirs) {
    const mine = kept();
    keep({ ...mine, best: Math.max(mine.best, theirs.best || 0), seen: together(mine.seen, theirs.seen) });
    if (root.dataset.phase === 'ready') goals();
} });

/* ---------------------------------------------------------------- the clock */

let shownSeconds = null;
const seconds = () => Math.max(0, Math.ceil(left()));
function tick() {
    const now = seconds();
    if (now !== shownSeconds) {
        shownSeconds = now;
        $('[data-clock]').textContent = now;
        $('[data-clock]').classList.toggle('is-low', now <= 10);
        if (began && now <= 5 && now > 0) sfx.countdown();
    }
    if (began && left() <= 0) finish();
}
function clock(change) {
    extra += change;
    const node = $('[data-cost]');
    node.textContent = change < 0 ? `−${-change}` : `+${change}`;
    node.classList.toggle('is-back', change > 0);
    if (!still.matches) node.animate([{ opacity: 1, transform: 'translateY(0) scale(1.25)' }, { opacity: 1, transform: 'translateY(2px)', offset: 0.6 }, { opacity: 0, transform: 'translateY(12px)' }], { duration: 900, easing: 'ease-out' });
    tick();
}

/* ---------------------------------------------------------------- words */

function say(text, mood = '') {
    $('[data-open]').textContent = text;
    $('[data-open]').dataset.mood = mood;
}
function ask() {
    const open = above(engine, models, last(), used()).length;
    $('[data-ask]').innerHTML = `What beats <b>${esc(a(nameOf(last())))}</b>?`;
    say(open === 1 ? 'Only 1 animal does.' : open < 12 ? `Only ${open} animals do.` : `${nf(open)} animals do.`);
    return open;
}
function count(height) {
    $('[data-height]').textContent = height;
    $('[data-unit]').textContent = height === 1 ? 'animal' : 'animals';
}
const STEPS = { perfect: 'Perfect step', small: 'Small step', big: 'Big jump', huge: 'Overkill' };
let stampTurn = 0;
function stamp(words, grade) {
    const node = $('[data-stamp]'), now = (stampTurn += 1);
    node.textContent = words;
    node.dataset.grade = grade;
    node.hidden = !words;
    if (words && !still.matches) node.animate([{ scale: 1.9, opacity: 0 }, { scale: 0.94, opacity: 1, offset: 0.6 }, { scale: 1, opacity: 1 }], { duration: 190, easing: 'ease-out' });
    setTimeout(() => { if (now === stampTurn) node.hidden = true; }, 900);
}

/* ---------------------------------------------------------------- the box */

const picker = makePicker(root, {
    stay: true,
    blocked: (slug) => (used().includes(slug) ? 'Already on the ladder' : models.has(slug) ? '' : inGame(slug) ? 'Can’t fight on land' : 'Not in this game'),
    look() {},
    pick: (slug, typed) => send(slug, { typed }),
    hint: () => '',
    // Whoever can still climb comes first. "Dog", "bear" and other words that many share mean the one that fits best, once: the second
    // time somebody has to choose.
    sort(found, query, sure) {
        const typed = plain(query), kind = kindOf(typed);
        const named = found.filter((animal) => animal === sure || singles(typed).some((word) => plain(animal.n).includes(word))); // not by its Latin name
        const all = [...new Set([...(sure ? [sure] : []), ...(kind ? kind.slugs.map((slug) => animals.get(slug)).filter(Boolean) : []), ...named])];
        const fits = (animal) => models.has(animal.s) && !used().includes(animal.s);
        const word = kind?.word || singles(typed).find((each) => all.filter(({ n }) => plain(n).split(' ').includes(each)).length > 1);
        const open = all.filter(fits), rest = all.filter((animal) => !fits(animal));
        if (sure || !word || told.has(word) || typed.length < 3) return [...open, ...rest];
        const how = new Map(open.map((animal) => [animal, meet(engine, models, animal.s, last())]));
        const group = (animal) => (how.get(animal).end === 'win' ? (known.has(animal.s) ? 0 : 1) : 2);
        return [...open.sort((x, y) => group(x) - group(y) || how.get(x).hp - how.get(y).hp), ...rest];
    },
    lost(query, sent) {
        const word = notYet(query);
        if (!word) return '';
        if (sent && root.dataset.phase === 'climb') missing(word);
        return `We don’t have a ${word} yet. Try another.`;
    }
});
// It's our fault that it isn't here, so the time comes back, once for each.
function missing(word) {
    picker.clear();
    const fresh = !told.has(word);
    told.add(word);
    say(`We don’t have a ${word} yet.${fresh ? ' Our bad, have 3 seconds.' : ''}`);
    if (!fresh) return;
    clock(BACK);
    measure('ladder_missing', { word });
}

/* ---------------------------------------------------------------- one step */

function send(slug, { hinted = false, typed = '' } = {}) {
    if (!['ready', 'climb'].includes(root.dataset.phase) || !models.has(slug)) return;
    if (!began) {
        began = performance.now();
        root.dataset.phase = 'climb';
        timer = setInterval(tick, 100);
        measure('ladder_start', { from: start === START ? 'ladybug' : 'animal', friend: friend ? 1 : 0 });
    }
    if (left() <= 0) return finish();
    const from = last(), how = meet(engine, models, slug, from), one = figures.get(slug);
    $('[data-starters]').hidden = true;
    for (const word of singles(plain(typed))) told.add(kindOf(word)?.word || word);
    if (how.end !== 'win') {
        wrong += 1;
        clock(-WRONG);
        stamp(how.end === 'draw' ? 'Draw' : 'Loses', 'loss');
        say(`${nameOf(slug)} ${how.end === 'draw' ? 'only draws' : 'loses'}. What else?`, 'wrong');
        afterPicture(() => stage.bounce(one));
        return;
    }
    const past = between(engine, models, from, slug, used());
    const before = kept().seen, fresh = metIn(before) > 0 && !seenOf(before, list).includes(slug); // on somebody's first ladder everybody is new
    chain.push(slug);
    steps.push({ past, hinted, fresh });
    count(chain.length);
    if (!still.matches) $('[data-height]').animate([{ transform: 'scale(1.55)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
    const open = ask(), grade = stepName(past.length);
    stamp(STEPS[grade] || '', grade);
    afterPicture(() => stage.climb(one, { fresh }));
    if (hinted) clock(-HELP);
    if (open || root.dataset.phase !== 'climb') return;
    clearInterval(timer);
    held = left();
    root.dataset.phase = 'top';
    setTimeout(() => finish(true), still.matches ? 0 : 900);
}

$('[data-help]').addEventListener('mousedown', (event) => event.preventDefault());
$('[data-help]').addEventListener('click', () => {
    if (root.dataset.phase !== 'climb') return;
    const slug = helper(engine, models, last(), used(), known);
    picker.clear();
    if (slug) send(slug, { hinted: true });
});
$('[data-starters]').addEventListener('click', (event) => {
    const button = event.target.closest('[data-first]');
    if (!button) return;
    send(button.dataset.first);
    $('[data-input]').focus({ preventScroll: true });
});

/* ---------------------------------------------------------------- the end */

const rung = (slug, words, fresh = false) => `<li><img src="${picture(figures.get(slug), figures.get(slug).widths[0])}" width="64" height="44" alt="" loading="lazy"><b>${esc(nameOf(slug))}${fresh ? ' <i>new</i>' : ''}</b><span>${esc(words)}</span></li>`;
function finish(top = false) {
    if (root.dataset.phase === 'over') return;
    clearInterval(timer);
    picker.close();
    const height = chain.length, before = kept(), { seen, fresh } = meetFirst(before.seen, chain, list), spare = seconds();
    const record = start === START && height > before.best;
    if (height) keep({ ...before, best: start === START ? Math.max(before.best, height) : before.best, seen });
    root.dataset.phase = 'over';
    $('[data-clock]').textContent = spare;
    if (height > 7) sfx.win(); else sfx.ko();
    $('[data-end-title]').textContent = many(height);
    const from = `From ${a(nameOf(start))} to ${a(nameOf(last()))}`, open = above(engine, models, last(), used()).length, veteran = metIn(before.seen) > 0;
    $('[data-end-line]').textContent = !height ? `Nobody got past the ${nameOf(start)} this time.`
        : top ? `${from}. That’s the top${spare > 4 ? `, with ${spare} seconds to spare. Try to fit in more.` : '.'}`
            : `${from} in ${SECONDS} seconds. ${open === 1 ? 'One animal was' : `${nf(open)} animals were`} still above you.`;
    $('[data-end-best]').textContent = start !== START || !height ? '' : record && before.best ? `New best. It was ${before.best} before.` : record ? '' : height === before.best ? 'Your best again.' : `Your best is ${before.best}.`;
    $('[data-end-goal]').textContent = !friend ? '' : height > friend.length ? `Your friend got ${friend.length}. You’re higher.` : height === friend.length ? 'Exactly as high as your friend.' : `Your friend got ${friend.length}.`;
    const all = metIn(seen);
    $('[data-met]').hidden = !height;
    $('[data-met-words]').innerHTML = `${veteran && fresh.length ? `<b>${fresh.length} new.</b> ` : ''}You’ve climbed with ${all} of ${climbers.size} animals.`;
    $('[data-met]').style.setProperty('--full', (all / climbers.size).toFixed(3));
    const widest = steps.map((step, index) => ({ ...step, from: used()[index], to: chain[index] })).sort((x, y) => y.past.length - x.past.length)[0];
    $('[data-gap]').hidden = !widest || widest.past.length < 5;
    if (widest?.past.length) $('[data-gap]').innerHTML = `Your biggest step went from ${esc(a(nameOf(widest.from)))} to ${esc(a(nameOf(widest.to)))}, past <b>${many(widest.past.length)}</b>. ${esc(listed(some(engine, models, widest.past, known).map(nameOf)))} fit in between.`;
    const went = ({ past, hinted }) => (hinted ? 'A hint' : past.length ? `Past ${many(past.length)}` : 'Perfect step');
    $('[data-rungs]').innerHTML = [rung(start, 'Start'), ...chain.map((slug, index) => rung(slug, went(steps[index]), steps[index].fresh))].reverse().join('');
    $('[data-theirs]').hidden = !friend;
    if (friend) $('[data-their-rungs]').innerHTML = [rung(start, 'Start'), ...friend.map((slug) => rung(slug, chain.includes(slug) ? 'You too' : ''))].reverse().join('');
    $('[data-end]').hidden = false;
    $('[data-end-title]').focus({ preventScroll: true });
    picker.toTop();
    pay.show({ start, chain: [...chain] });
    // The page has its new shape a picture later.
    if (height) requestAnimationFrame(() => stage.ride(count));
    measure('ladder_finish', { height, wrong, top: top ? 1 : 0, fresh: fresh.length, friend: friend ? 1 : 0 });
}

function goals() {
    const { best } = kept();
    $('[data-goal]').textContent = friend ? `Your friend climbed ${many(friend.length)}. Get higher.` : start === START && best ? `Your best is ${best}.` : '';
}
function open(from = START) {
    clearInterval(timer);
    [start, chain, steps, began, extra, wrong, held, shownSeconds, told] = [from, [], [], 0, 0, 0, null, null, new Set()];
    root.dataset.phase = 'ready';
    $('[data-end]').hidden = true;
    $('[data-said]').textContent = '';
    $('[data-stamp]').hidden = true;
    pay.hide();
    count(0);
    goals();
    const first = ['hornet', 'house-cat', 'african-elephant'].filter((slug) => slug !== start && meet(engine, models, slug, start).end === 'win');
    $('[data-starters]').innerHTML = first.map((slug) => `<button type="button" data-first="${slug}"><img src="${picture(figures.get(slug), figures.get(slug).widths[0])}" width="56" height="44" alt=""><span>${esc(nameOf(slug))}</span></button>`).join('');
    $('[data-starters]').hidden = first.length < 2;
    stage.clear();
    stage.first(figures.get(start));
    ask();
    tick();
    picker.open('Type an animal', { focus: matchMedia('(pointer: fine)').matches });
}
$('[data-again]').addEventListener('click', () => { open(start); picker.toTop(); $('[data-input]').focus({ preventScroll: true }); });

// A phone's keyboard: how much of the page it leaves (--seen, for the picture's height). The animals keep up with the picture.
const seenPart = () => root.style.setProperty('--seen', `${Math.round(visualViewport.height)}px`);
if (globalThis.visualViewport) { visualViewport.addEventListener('resize', seenPart); seenPart(); }
new ResizeObserver(() => stage.resized()).observe($('[data-stage]'));

$('[data-share]').addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}#${start}/${pack(chain, list)}`, text = `Animal Ladder: ${many(chain.length)} from ${a(nameOf(start))} to ${a(nameOf(last()))} in ${SECONDS} seconds. Get higher?`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ text, url }); measure('share', { method: 'native', content_type: 'ladder' }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); measure('share', { method: 'copy', content_type: 'ladder' }); $('[data-said]').textContent = 'Copied. Paste it to a friend.'; } catch { $('[data-said]').textContent = url; }
});

function arrive() {
    const [, slug, theirs] = location.hash.match(/^#([a-z-]+)(?:\/([0-9a-z]+))?$/) || [];
    const from = models.has(slug) ? slug : START, up = unpack(theirs, list);
    friend = up.length && heightOf(engine, models, up, from) ? up : null;
    open(from);
}
Promise.all([loadAnimalIndex(), fetch('/data/animal-sizes.json').then((answer) => answer.json())]).then(([all, sizes]) => {
    figures = new Map(sizes.map((one) => [one.s, one]));
    animals = new Map(all.map((animal) => [animal.s, animal]));
    models = new Map(all.filter((animal) => canClimb(animal) && figures.has(animal.s)).map((animal) => [animal.s, toModel(animal)]));
    known = new Set(names.filter((slug) => models.has(slug)));
    climbers = new Set(above(engine, models, START));
    picker.load(all);
    arrive();
    addEventListener('hashchange', arrive);
}, () => { $('[data-ask]').textContent = 'The animals didn’t load. Refresh the page to try again.'; });
