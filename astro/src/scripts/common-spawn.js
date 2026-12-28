// The full round and the single board on /games-like-krillion/opposite share the same controls.
import { gameLink } from './game-link.js';
import { newCode } from '../lib/again.mjs';
import { BAD, FIRST, SECONDS, forgotten, friend, judgeBoard, rankOf, roundOf, ruleOf, verdict } from '../lib/common-spawn.mjs';
import { ASKS, bookOf, filesFor, james } from '../lib/rare.mjs';
import { traitWord } from '../lib/trait-word.mjs';
import { measure } from './analytics.js';
import { drawThree } from './daily-three.js';
import { again, file, names, photo, small } from './rare-card.js';
import { sfx } from './sfx.js';

const box = document.querySelector('[data-common]');
const $ = (name) => box.querySelector(`[data-${name}]`);
const form = box.querySelector('form');
const input = form.querySelector('input');
const lines = [...$('lines').children];
const taste = 'taste' in box.dataset;
const boards = { [box.dataset.first]: JSON.parse(box.dataset.board) };
const intro = $('intro').textContent;
const key = 'abs-common-best';
const still = matchMedia('(prefers-reduced-motion: reduce)');
let best = null;
if (!taste) {
    try { best = localStorage.getItem(key); } catch { /* private browsing */ }
}
let round, board, clock, ends, pending, credits;
let serial = 0;
const traits = new Map();
const rules = (id) => {
    if (ASKS[id]) return Promise.resolve(ruleOf(id));
    if (!traits.has(id)) traits.set(id, file(`traits/${id}`).then((list) => ruleOf(id, list)).catch((error) => { traits.delete(id); throw error; }));
    return traits.get(id);
};
function loadBoards() {
    if (!pending) pending = fetch('/data/boards.json').then((response) => {
        if (!response.ok) throw new Error(response.status);
        return response.json();
    }).then((all) => Object.assign(boards, all)).catch((error) => { pending = null; throw error; });
    return pending;
}
function prepare() {
    rules(board.id).catch(() => {});
    if (!taste) loadBoards().catch(() => {});
    if (!credits) credits = file('credits').then((all) => { showCredits(all); return all; }).catch(() => { credits = null; });
}
const element = (tag, words) => {
    const node = document.createElement(tag);
    if (words) node.textContent = words;
    return node;
};
function showCredits(all) {
    const list = $('credits');
    list.replaceChildren();
    for (const [id, name] of round.photos) {
        if (!all?.[id]) continue;
        const [who, license, source] = all[id];
        const link = element('a', who);
        link.href = `https://commons.wikimedia.org/wiki/${encodeURIComponent(source.replace(/ /g, '_'))}`;
        link.target = '_blank';
        link.rel = 'noopener';
        const row = element('p', `${name}: `);
        row.append(link, `, ${license}`);
        list.append(row);
    }
    box.querySelector('details').hidden = !list.children.length;
}
function display(row, figure, large = true) {
    const [name, id] = row;
    const img = figure.querySelector('img');
    img.hidden = !id;
    if (id) img.src = large ? photo(id) : small(id);
    figure.querySelector('figcaption').textContent = name;
}
function fitName(label) {
    label.style.fontSize = '';
    label.classList.remove('two');
    if (!label.clientWidth) return;
    // Rather two lines than letters nobody can read. Every system draws letters a little wider or narrower, so measure until it fits.
    if (label.scrollWidth > label.clientWidth * 1.25) label.classList.add('two');
    let size = parseFloat(getComputedStyle(label).fontSize);
    while (size > 10 && (label.scrollWidth > label.clientWidth || label.offsetHeight > label.parentElement.clientHeight)) label.style.fontSize = `${size -= .5}px`;
}
const fitNames = () => $('lines').querySelectorAll('span').forEach(fitName);
new ResizeObserver(fitNames).observe($('lines'));
document.fonts.ready.then(fitNames);

function flip(index, found) {
    const row = board.top[index];
    const [name, id] = row;
    const line = lines[index];
    line.removeAttribute('data-hint');
    if (id) {
        const img = element('img');
        img.alt = '';
        img.src = small(id);
        line.append(img);
        round.photos.set(id, name);
        credits?.then(showCredits);
    }
    const label = element('span', name);
    line.append(label);
    fitName(label);
    line.classList.add(found ? 'found' : 'left');
    if (found) {
        board.open.add(index);
        round.found++;
        $('count').textContent = `${board.open.size} of 10`;
        display(row, $('last'));
        sfx.hit();
    }
}

function fitScreen() {
    const tight = board?.playing && (document.activeElement === input || (window.visualViewport?.height || innerHeight) < 560);
    box.classList.toggle('cs-tight', Boolean(tight));
    if (tight && document.body.classList.contains('on-air')) {
        window.scrollTo(0, 0);
        document.querySelector('.screen').scrollTop = 0;
    }
}
function onAir(active) {
    document.body.classList.toggle('on-air', active);
    fitScreen();
    if (!taste || active) {
        window.scrollTo(0, 0);
        document.querySelector('.screen').scrollTop = 0;
    }
}
window.visualViewport?.addEventListener('resize', fitScreen);
window.addEventListener('resize', fitScreen);
input.addEventListener('focus', () => { onAir(true); prepare(); });
input.addEventListener('blur', () => {
    if (board.playing && !ends) onAir(false);
    else fitScreen();
});
form.querySelector('button').addEventListener('pointerdown', (event) => event.preventDefault());

function tick() {
    const left = Math.max(0, Math.ceil((ends - performance.now()) / 1000));
    $('clock').textContent = left;
    if (left > 0 && left <= 20 && !board.hinted) {
        board.hinted = true;
        lines.forEach((line, i) => {
            if (!board.open.has(i)) line.dataset.hint = board.top[i][0].slice(0, board.id.length === 1 ? 2 : 1);
        });
        $('notice').textContent = 'First letters are showing.';
    }
    if (!left && !board.judging) finishBoard();
}
function startClock() {
    if (ends) return;
    onAir(true);
    ends = performance.now() + SECONDS * 1000;
    clock = setInterval(tick, 100);
}
input.addEventListener('input', () => {
    if (!board.playing || !/\p{L}/u.test(input.value)) return;
    startClock();
    prepare();
    for (const start of filesFor(traitWord(board.id, input.value))) names(start).catch(() => {});
});
function marks() {
    $('misses').setAttribute('aria-label', `${board.misses} misses`);
    [...$('misses').children].forEach((mark, i) => mark.classList.toggle('miss', i < board.misses));
}
function miss(reason) {
    board.misses++;
    marks();
    $('says').textContent = reason;
}
form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const typed = input.value.trim();
    const word = traitWord(board.id, typed);
    const starts = filesFor(word);
    if (!board.playing || board.judging || !starts.length) return;
    startClock();
    if (performance.now() >= ends) { tick(); return; }
    input.focus({ preventScroll: true });
    const mine = board;
    const { id } = board;
    board.judging = true;
    let got, book;
    try {
        const [rule, ...files] = await Promise.all([rules(id), ...starts.map(names)]);
        book = bookOf(...files);
        got = judgeBoard(rule, mine, word, book);
    } catch {
        if (board === mine) { board.judging = false; $('says').textContent = 'No connection. Tap Go again.'; }
        return;
    }
    if (board !== mine) return;
    board.judging = false;
    if (!round.started && !taste) { round.started = true; measure('common_start'); }
    if (input.value.trim() === typed) input.value = '';
    const unknown = 'We don’t know that one. Check the spelling.';
    if (got.is === 'pig') $('says').textContent = 'No pigs in this one. Try another.';
    else if (got.is === 'human') $('says').textContent = 'nice try.';
    else if (BAD.test(typed) || BAD.test(got.name || '')) $('says').textContent = unknown;
    else if (got.is === 'unknown') $('says').textContent = (ASKS[id] && james(id, typed, book)) || unknown;
    else if (got.is === 'no') miss(ASKS[id]?.[1] || 'We don’t have that one on this list.');
    else {
        const rank = rankOf(board, got);
        if (!rank || rank > 10) {
            round.typed[round.at].push(typed);
            round.others.push([got.name, got.photo]);
        }
        if (!rank) $('says').textContent = `${got.name} fits, but it isn’t in the top ten.`;
        else if (rank > 10) $('says').textContent = `${got.name} fits, but it’s number ${rank}.`;
        else if (board.open.has(rank - 1)) {
            again(lines[rank - 1], 'repeat');
            $('says').textContent = 'You had that one already.';
        } else {
            round.typed[round.at].push(typed);
            round.boards[round.at].push([got.name, got.photo]);
            flip(rank - 1, true);
            $('says').textContent = `${board.top[rank - 1][0]} is number ${rank}.`;
        }
    }
    if (board.misses === 3 || board.open.size === 10) finishBoard();
    else tick();
});

function finishBoard() {
    clearInterval(clock);
    board.playing = false;
    form.hidden = true;
    input.blur();
    const mine = board;
    const missed = lines.map((_, i) => i).filter((i) => !board.open.has(i));
    round.missed.push(...missed.map((index) => ({ index, row: board.top[index] })));
    if (!taste && round.at === 2) {
        best = Math.max(round.found, Number(best) || 0);
        try {
            best = Math.max(best, Number(localStorage.getItem(key)) || 0);
            localStorage.setItem(key, String(best));
        } catch { /* keep it in this tab */ }
        measure('common_finish', { found: round.found });
        gameLink($('best'), {
            game: 'common', code: round.code, typed: round.typed
        }, { boards: round.boards, others: round.others });
    }
    const done = () => {
        if (board !== mine) return;
        const name = board.top[missed[0]]?.[0].toLowerCase();
        const forgot = name ? `you forgot the ${name}. the ${name}.` : 'Full board.';
        $('says').textContent = board.misses === 3 ? `${$('says').textContent} ${forgot}` : forgot;
        if (!taste) {
            $('next').textContent = round.at === 2 ? 'See my score' : 'Next board';
            $('next').hidden = false;
            $('next').focus({ preventScroll: true });
        }
        onAir(!taste);
    };
    if (!missed.length || still.matches) {
        for (const i of missed.reverse()) flip(i, false);
        done();
    } else {
        const step = 1000 / Math.max(1, missed.length - 1);
        missed.reverse().forEach((i, at) => setTimeout(() => { if (board === mine) flip(i, false); }, at * step));
        setTimeout(done, 1200);
    }
}
function score() {
    const { found, missed } = round;
    $('total').textContent = `${found} of 30`;
    $('best').textContent = `Your best: ${best} of 30`;
    $('verdict').textContent = verdict(found);
    $('sent').textContent = '';
    $('forgot').replaceChildren();
    const first = forgotten(missed);
    round.forgot = first[0]?.[0].toLowerCase();
    first.forEach((row, i) => {
        const figure = element('figure');
        figure.append(element('img'), element('figcaption'));
        display(row, figure, !i);
        if (!i) figure.querySelector('figcaption').textContent = `You missed the ${round.forgot}.`;
        $('forgot').append(figure);
    });
    $('play').hidden = true;
    $('end').hidden = false;
    onAir(false);
    $('total').focus({ preventScroll: true });
    drawThree();
}
$('share')?.addEventListener('click', async () => {
    const missed = round.forgot ? `I missed the ${round.forgot}.` : 'All three boards cleared.';
    const text = `Common Spawn: I found ${round.found} of 30. ${missed} Same boards for you. Can you beat it?`;
    const url = `${location.origin}/common-spawn#beat-${round.found}-${round.code}`;
    measure('share', { content_type: 'common_spawn' });
    try { await navigator.share({ text, url }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); $('sent').textContent = 'Copied. Paste it to a friend.'; }
    catch { $('sent').textContent = url; }
});

async function deal(at, focus = false) {
    const mine = ++serial;
    clearInterval(clock);
    ends = 0;
    const id = round.ids[at];
    board = { id, playing: false };
    if (!taste) $('next').hidden = true;
    if (!boards[id]) {
        input.disabled = true;
        $('ask').textContent = 'Loading…';
        try { await loadBoards(); } catch {
            if (serial === mine) {
                $('ask').textContent = 'No connection.';
                $('next').hidden = false;
                $('next').textContent = 'Try again';
                board.retry = at;
            }
            return;
        }
        if (serial !== mine) return;
    }
    round.at = at;
    board = { id, ...boards[id], playing: true, open: new Set(), misses: 0 };
    input.disabled = false;
    input.value = '';
    form.hidden = false;
    marks();
    if (!taste) $('turn').textContent = `Board ${at + 1} of 3`;
    $('ask').textContent = board.question;
    $('clock').textContent = SECONDS;
    $('count').textContent = '0 of 10';
    $('says').textContent = '';
    $('notice').textContent = '';
    $('last').querySelector('img').hidden = true;
    $('last').querySelector('figcaption').textContent = 'What’s number one?';
    for (const line of lines) {
        line.className = '';
        line.removeAttribute('data-hint');
        line.replaceChildren(line.firstElementChild);
    }
    if (focus) input.focus({ preventScroll: true });
    if (at) startClock();
    fitScreen();
}
function open(code, dare) {
    round = { others: [], typed: [[], [], []], boards: [[], [], []], ids: taste ? [box.dataset.first] : roundOf(code), code, found: 0, missed: [], photos: new Map() };
    $('intro').textContent = dare ? `A friend found ${dare.found} of 30. Beat that.` : intro;
    $('play').hidden = false;
    if (!taste) $('end').hidden = true;
    box.querySelector('details').hidden = true;
    box.querySelector('details').open = false;
    onAir(false);
    deal(0);
}
$('next')?.addEventListener('click', () => {
    if (board.retry != null) deal(board.retry, true);
    else if (round.at === 2) score();
    else deal(round.at + 1, true);
});
$('again')?.addEventListener('click', () => {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    open(newCode());
    input.focus({ preventScroll: true });
});
function visit() {
    const dare = !taste && friend(location.hash);
    open(dare?.code || (best === null ? FIRST : newCode()), dare);
}
if (!taste) addEventListener('hashchange', visit);
visit();
