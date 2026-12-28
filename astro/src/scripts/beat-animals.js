import { unitPair } from '../lib/unit-text.mjs';
// Runs /animals-i-could-beat-in-a-fight (components/BeatAnimals.astro): one animal after the other walks in, a tap on a tier sends it there, and
// after the last one the numbers go through the list. The rules, the lists and what a link means are in lib/beat.mjs.
import { gameLink } from './game-link.js';
import { LISTS, PAY, POLL, SIZE, TIERS, between, isDone, judge, linkOf, readLink, says, takesOn, tierOf, verdict, worst } from '../lib/beat.mjs';
import { photoPlace, picture } from '../lib/size-html.mjs';
import { measure } from './analytics.js';
import { makeBracketPay } from './bracket-pay.js';
import { preparePrizes } from './load-effects.js';
import { answerEarly } from './early-tap.js';
import { still } from './extreme-diff-show.js';
import { sfx } from './sfx.js';
import { authApi, escapeHtml as esc, toast } from './site.js';

const root = document.querySelector('[data-beat]');
const $ = (selector) => root.querySelector(selector);
const rows = [...root.querySelectorAll('[data-row]')];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, still ? 0 : ms));
const page = location.pathname;
const nextOf = (id) => (id % LISTS.length) + 1;

/* ---------------------------------------------------------------- what stays on this device */

// on: the list that's open. picks: every list as far as it got. saved: on an account. counted: in everybody's answers.
const KEY = 'abs:beat';
function read() {
    let kept = {};
    try { kept = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* nothing kept, or not allowed to keep anything */ }
    const picks = Object.fromEntries(Object.entries(kept.picks || {}).filter(([id, some]) => LISTS[id - 1] && /^[0-4]{0,20}$/.test(some)));
    const ids = (list) => (Array.isArray(list) ? list.filter((id) => LISTS[id - 1]) : []);
    return { on: LISTS[kept.on - 1] ? kept.on : 1, picks, saved: ids(kept.saved), counted: ids(kept.counted) };
}
const kept = read();
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* full, or not allowed */ } };

const lists = { 1: JSON.parse($('[data-list]').textContent) };
let loading = null;
const loadAll = () => (loading ||= fetch('/data/beat-lists.json').then((answer) => { if (!answer.ok) throw new Error(answer.status); return answer.json(); }).then((more) => Object.assign(lists, more)).catch((error) => { loading = null; throw error; }));

let id = 1;
let animals = lists[1];
let picks = '';
let friend = null; // { id, picks } from a friend's link
let ready = null; // the picture as a file, once it's drawn
let run = 0; // counts up with every list on the screen, so nothing late from the last one gets in

/* ---------------------------------------------------------------- the stage */

const photoOf = (one) => picture(one, one.widths.find((width) => width >= 512) || one.widths.at(-1));
const thumbOf = (one) => picture(one, one.widths[0]);
function stand(one, walks = true) {
    if (picks.length === SIZE - 1) preparePrizes();
    const pair = $('[data-pair]');
    pair.style.setProperty('--w', one.w);
    pair.style.setProperty('--h', one.h);
    const photo = $('[data-photo]');
    photo.toggleAttribute('data-turned', !one.left);
    const img = document.createElement('img');
    img.src = photoOf(one);
    img.alt = '';
    img.style.cssText = photoPlace(one);
    photo.replaceChildren(img);
    $('[data-says]').textContent = says(one.s);
    $('[data-name]').textContent = one.name;
    $('[data-name]').parentElement.style.setProperty('--n', one.name.length);
    $('[data-kg]').innerHTML = one.kg ? unitPair(one.kg, 'us-first') : '';
    $('[data-count]').textContent = Math.min(picks.length + 1, SIZE);
    $('[data-undo]').hidden = !picks.length;
    if (walks && !still) {
        $('[data-them]').animate([{ transform: 'translateX(46cqw)' }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2, .8, .3, 1)' });
        $('[data-says]').animate([{ scale: 0, opacity: 0 }, { scale: 0, opacity: 0, offset: .55 }, { scale: 1, opacity: 1 }], { duration: 480, easing: 'cubic-bezier(.3, 1.3, .5, 1)' });
    }
    for (const one of animals.slice(picks.length + 1, picks.length + 3)) new Image().src = photoOf(one);
}

function chip(one, index) {
    const item = document.createElement('li');
    item.dataset.at = index;
    item.innerHTML = `<img src="${thumbOf(one)}" width="48" height="36" alt="${esc(one.name)}" />`;
    return item;
}
// From where it stands into the row.
function fly(item, row) {
    const from = $('[data-photo]').getBoundingClientRect();
    const to = item.firstElementChild.getBoundingClientRect();
    const fits = Math.min(to.width / from.width, to.height / from.height);
    const flying = $('[data-photo]').cloneNode(true);
    const inner = document.createElement('span');
    inner.className = 'bt-fly';
    inner.style.cssText = `width:${from.width}px;height:${from.height}px`;
    flying.style.position = 'absolute';
    inner.append(flying);
    document.body.append(inner);
    item.classList.add('wait');
    const [x, y] = [to.left + (to.width - from.width * fits) / 2, to.top + (to.height - from.height * fits) / 2];
    inner.animate([{ transform: `translate(${from.left}px, ${from.top}px)` }, { transform: `translate(${x}px, ${y}px) scale(${fits})` }], { duration: 230, easing: 'cubic-bezier(.5, 0, .8, .6)', fill: 'forwards' }).finished.catch(() => {}).then(() => {
        inner.remove();
        item.classList.remove('wait');
        sfx.hit();
        item.animate([{ scale: 1.5 }, { scale: 1 }], { duration: 170, easing: 'ease-out' });
        row.classList.add('hit');
        setTimeout(() => row.classList.remove('hit'), 140);
    });
}

const used = [];
function take(one, tier) {
    const lines = takesOn(tierOf(one.wins) - tier);
    const fresh = lines.filter((line) => !used.includes(line));
    const line = (fresh.length ? fresh : lines)[Math.floor(Math.random() * (fresh.length || lines.length))];
    used.push(line);
    if (used.length > 9) used.shift();
    const box = $('[data-take]');
    box.innerHTML = `<img src="${thumbOf(one)}" width="34" height="26" alt="" /><span><b>${esc(one.name)}</b> ${esc(line)}</span>`;
    if (!still) box.animate([{ transform: 'translateX(-14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
}

let last = 0;
function choose(tier) {
    if (root.dataset.phase !== 'play' || picks.length >= SIZE || performance.now() - last < 140) return;
    last = performance.now();
    const index = picks.length;
    if (!index) measure('beat_start', { list: id });
    if (index === 2) loadAll().catch(() => {});
    picks += tier;
    kept.on = id;
    kept.picks[id] = picks;
    keep();
    const item = chip(animals[index], index);
    rows[tier].append(item);
    if (still) sfx.hit(); else fly(item, rows[tier].parentElement);
    take(animals[index], tier);
    if (picks.length < SIZE) return stand(animals[picks.length]);
    $('[data-undo]').hidden = true;
    const mine = run;
    setTimeout(() => { if (mine === run) finish(true); }, still ? 0 : 520);
}
function undo() {
    if (root.dataset.phase !== 'play' || !picks.length) return;
    picks = picks.slice(0, -1);
    kept.picks[id] = picks;
    keep();
    root.querySelector(`li[data-at="${picks.length}"]`)?.remove();
    sfx.back();
    stand(animals[picks.length]);
}

/* ---------------------------------------------------------------- the numbers go through it */

const fightOf = (one) => (one.page ? `/compare/human-vs-${one.s}` : `/compare?a=human&b=${one.s}`);

function label(result, index) {
    const one = animals[index];
    const item = root.querySelector(`li[data-at="${index}"]`);
    if (!item || item.querySelector('small')) return;
    item.classList.add(['under', 'right', 'over'][result.off[index] + 1]);
    const link = document.createElement('a');
    link.href = fightOf(one);
    link.title = `You against ${one.name}: ${one.wins} of 100`;
    link.append(item.firstElementChild);
    item.append(link);
    item.insertAdjacentHTML('beforeend', `<small>${one.wins}</small>`);
}

async function finish(first) {
    const mine = ++run;
    const result = judge(picks, animals.map(({ wins }) => wins));
    const say = verdict(result);
    root.dataset.phase = 'done';
    ready = null;
    import('./beat-picture.js').then(({ draw }) => draw({ animals, picks, result, say })).then((file) => { if (mine === run) ready = file; }).catch(() => {});
    $('[data-send]').hidden = false;
    $('[data-pair]').hidden = true;
    $('[data-result]').hidden = false;
    pay.show(first);
    gameLink($('[data-line]'), { game: 'beat', id, picks }, null, first);
    $('[data-undo]').hidden = true;
    $('[data-line]').textContent = '';
    $('[data-sum]').textContent = '';
    $('[data-take]').textContent = 'The numbers: how many of 100 fights you’d win. Red is too brave, blue is too shy.';
    $('[data-name]').parentElement.hidden = true;
    $('[data-word]').textContent = say.word;
    for (const button of root.querySelectorAll('[data-tier]')) button.tabIndex = -1;
    const big = $('[data-big]');
    const order = rows.flatMap((row) => [...row.children].map((item) => Number(item.dataset.at)));
    if (first) {
        measure('beat_finish', { list: id, score: say.big });
        big.textContent = '0';
        scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
        await pause(500);
        for (const [step, index] of order.entries()) {
            if (mine !== run) return;
            label(result, index);
            big.textContent = Math.round(say.big * (step + 1) / order.length);
            sfx.tick();
            await pause(95);
        }
        await pause(260);
        if (mine !== run) return;
        sfx[say.big >= 45 ? 'ko' : 'impact']();
        if (!still) big.parentElement.animate([{ transform: 'scale(1.5)' }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2, .9, .3, 1)' });
    } else for (const index of order) label(result, index);
    big.textContent = say.big;
    $('[data-line]').textContent = say.line;
    $('[data-sum]').innerHTML = `You said you’d beat <b>${result.said}</b> of ${SIZE}.<br />The numbers say <b>${result.real}</b>.`;
    ending(result);
    if (first) $('[data-result]').focus({ preventScroll: true });
    count(mine);
}

function ending(result) {
    fact();
    const off = worst(result, animals.map(({ wins }) => wins));
    const box = $('[data-worst]');
    box.hidden = !off.length;
    box.lastElementChild.innerHTML = off.map(({ index }) => {
        const one = animals[index];
        return `<li><a href="${fightOf(one)}"><img src="${picture(one, one.widths.find((width) => width >= 256) || one.widths.at(-1))}" width="92" height="74" alt="" loading="lazy" /><b>${esc(one.name)}</b><span>You said “${esc(TIERS[picks[index]].name)}”. In our numbers you win ${one.wins} of 100.</span><u>Watch the fight</u></a></li>`;
    }).join('');
    const other = friend?.picks && friend.id === id && friend.picks !== picks ? friend.picks : null;
    const line = $('[data-friend]');
    line.hidden = !other;
    if (other) {
        const { same, apart } = between(picks, other);
        line.innerHTML = same === SIZE ? '<b>You and your friend agree on everything. Suspicious.</b>'
            : `<b>You and your friend agree on ${same} of ${SIZE}. Sort this out:</b>${apart.map((index) => `<span>${esc(animals[index].name)}. You: ${TIERS[picks[index]].name}. Your friend: ${TIERS[other[index]].name}.</span>`).join('')}`;
    }
    $('[data-end]').hidden = false;
}

// "6 of 100 Americans say they'd beat a grizzly bear. You're one of them." YouGov asked about 15 animals; for the others it's everybody here,
// once there are enough of them (lib/beat.js).
const ENOUGH = 50;
function fact(everybody = null) {
    const box = $('[data-fact]');
    const said = (index) => picks[index] < 2;
    const about = (list, who) => {
        const rare = list.filter(({ index }) => said(index)).sort((a, b) => a.percent - b.percent)[0] || list.sort((a, b) => b.percent - a.percent)[0];
        return rare && `<b>${rare.percent} of 100 ${who}</b> say they’d beat ${esc(rare.as)}. You’re ${said(rare.index) ? '' : 'not '}one of them.`;
    };
    const asked = POLL.said.flatMap(({ slug, percent, as }) => { const index = animals.findIndex(({ s }) => s === slug); return index < 0 ? [] : [{ index, percent, as }]; });
    const here = everybody?.n >= ENOUGH ? animals.flatMap(({ s, name }, index) => (POLL.said.some(({ slug }) => slug === s) ? [] : [{ index, percent: Math.round(100 * everybody.yes[index] / everybody.n), as: `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}` }])) : [];
    const lines = [asked.length ? `${about(asked, 'Americans')} <a href="${POLL.link}" target="_blank" rel="noopener">YouGov, 2021</a>` : '', here.length ? about(here, 'people here') : ''].filter(Boolean);
    box.hidden = !lines.length;
    box.innerHTML = lines.join('<br />');
}
// Every finished list is counted once from this device, without anything about who it was.
async function count(mine) {
    if (kept.counted.includes(id)) return;
    kept.counted.push(id);
    keep();
    const answer = await authApi('beat-count', { method: 'POST', body: { id, picks } }).catch(() => null);
    if (mine === run && answer?.ok) fact(answer.body.data);
}

/* ---------------------------------------------------------------- lists */

async function open(to, { over = false } = {}) {
    const mine = ++run;
    if (!lists[to]) {
        try { await loadAll(); } catch { return toast('That didn’t load. Try again.'); }
        if (mine !== run) return;
    }
    id = to;
    animals = lists[id];
    if (over) delete kept.picks[id];
    picks = kept.picks[id] || '';
    kept.on = id;
    keep();
    pay.hide();
    root.dataset.phase = 'play';
    $('[data-send]').hidden = true;
    $('[data-end]').hidden = true;
    $('[data-result]').hidden = true;
    $('[data-pair]').hidden = false;
    $('[data-name]').parentElement.hidden = false;
    $('[data-take]').textContent = friend?.picks && friend.id === id ? friendSays() : 'No weapons, one on one. Tap where it belongs.';
    for (const row of rows) row.replaceChildren();
    for (const button of root.querySelectorAll('[data-tier]')) button.tabIndex = 0;
    for (const [index, tier] of [...picks].entries()) rows[tier].append(chip(animals[index], index));
    if (isDone(picks)) return finish(false);
    stand(animals[picks.length], false);
}
function friendSays() {
    const { said } = judge(friend.picks, animals.map(({ wins }) => wins));
    return `Your friend says they’d beat ${said} of these ${SIZE}. Your turn. No weapons.`;
}
function follow() {
    const link = readLink(location.hash);
    if (!link) return open(kept.on);
    friend = link.picks && link.picks !== kept.picks[link.id] ? link : null;
    open(link.id);
}

/* ---------------------------------------------------------------- sending it */

const words = () => {
    const { said, real } = judge(picks, animals.map(({ wins }) => wins)), say = verdict(judge(picks, animals.map(({ wins }) => wins)));
    return `animals i could beat in a fight, no weapons\ni said ${said} of ${SIZE}, the numbers say ${real}\n${say.big}% ${say.word}. your turn:`;
};
const address = () => `${location.origin}${page}${linkOf(id, picks)}`;
$('[data-share]').addEventListener('click', async () => {
    const text = words(), url = address();
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        // With a picture the address goes into the words: some apps drop it otherwise.
        const whole = ready && navigator.canShare?.({ files: [ready] }) ? { files: [ready], text: `${text}\n${url}` } : { text, url };
        try { await navigator.share(whole); measure('share', { method: 'native', content_type: 'beat_list' }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Copied. Paste it to a friend.'); measure('share', { method: 'copy', content_type: 'beat_list' }); } catch { toast(url); }
});
$('[data-save]').addEventListener('click', async () => {
    try {
        ready ||= await import('./beat-picture.js').then(({ draw }) => { const result = judge(picks, animals.map(({ wins }) => wins)); return draw({ animals, picks, result, say: verdict(result) }); });
        const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(ready), download: ready.name });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        measure('share', { method: 'picture', content_type: 'beat_list' });
    } catch { toast('The picture didn’t work out. Try again.'); }
});

/* ---------------------------------------------------------------- hands */

const pay = makeBracketPay({
    root,
    game: { action: 'beat', sent: 'lists', one: 'list', pay: PAY },
    pending: () => Object.entries(kept.picks).filter(([one, some]) => isDone(some) && !kept.saved.includes(Number(one))).map(([one, some]) => ({ id: Number(one), picks: some })),
    here: () => (root.dataset.phase === 'done' ? { id, saved: kept.saved.includes(id) } : null),
    markSaved(ids) { kept.saved = [...new Set([...kept.saved, ...ids])]; keep(); }
});
for (const button of root.querySelectorAll('[data-tier]')) button.addEventListener('click', () => choose(Number(button.dataset.tier)));
$('[data-undo]').addEventListener('click', undo);
$('[data-next]').addEventListener('click', () => {
    measure('beat_next', { list: nextOf(id) });
    friend = null;
    if (location.hash) history.replaceState(null, '', page);
    open(nextOf(id), { over: isDone(kept.picks[nextOf(id)]) });
    scrollTo({ top: 0 });
});
$('[data-again]').addEventListener('click', () => { open(id, { over: true }); scrollTo({ top: 0 }); });
addEventListener('hashchange', follow);
addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || root.dataset.phase !== 'play' || event.target.closest?.('input, textarea, select, dialog, [contenteditable]')) return;
    const key = event.key.toLowerCase(), tier = /^[1-5]$/.test(key) ? key - 1 : TIERS.findIndex((one) => one.id === key);
    if (tier >= 0) choose(tier);
    else if (key === 'backspace') undo();
    else return;
    event.preventDefault();
});
follow();
answerEarly(root);
