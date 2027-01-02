// Rare Spawn (/rare-spawn; components/RareSpawn.astro): seven questions per day and language, 25 seconds each, and as many rounds
// as somebody wants on /rare-spawn/unlimited, with an optional timer in English. You type an animal, its photo comes, and the points climb from common to legendary
// (lib/rare.mjs). lib/rare-day.mjs has the day and what is kept on this device. /de/rare-spawn is the same game in German: its questions,
// its animals and its words come from data/rare/abroad/de (lib/rare-abroad.mjs), and what the game says goes through say().
import { smallRoad } from '../lib/rare-editions.mjs';
import { countOnce, previousDrive } from '../lib/ja-key.mjs';
import { japaneseInput } from '../lib/japanese-input.mjs';
import { saidWord } from '../lib/quiet-guest.mjs';
import { gameLink } from './game-link.js';
import { CODE } from '../lib/again.mjs';
import { dayNumber } from '../lib/extreme-diff-day.mjs';
import { finished, finishedOn, keepBest, keepGame, newRound, numberOf, playIn, questionsOn, roundOf, savedGame } from '../lib/rare-day.mjs';
import { KINDS, SECONDS, SIZE, kindOf } from '../lib/rare.mjs';
import { count, say, speak, until } from '../lib/tongue.mjs';
import { measure } from './analytics.js';
import { drawThree } from './daily-three.js';
import { still } from './extreme-diff-show.js';
import { again, climb, file, namesIn, photo, shown, small, write } from './rare-card.js';
import { preparePrizes } from './load-effects.js';
import { sfx } from './sfx.js';
import { escapeHtml as esc, freshPage, loadAnimalIndex, scoreVisitor, toast, translateDays } from './site.js';
import { TITLE } from '../lib/heard.mjs';
import { COUNTED } from '../lib/counted.mjs';
import { stepOfKm, STEPS, topOf } from '../lib/ja-km.mjs';
import JA_KM from '../../../data/ja-km.json';
import { newRules, ROAD_CODE } from '../lib/rare-scale.mjs';

const box = document.querySelector('[data-rare]');
const $ = (name) => box.querySelector(`[data-${name}]`);
const views = [...box.querySelectorAll('[data-view]')];
const endless = 'endless' in box.dataset;
const roadLook = box.dataset.look === 'road';
let left = false;
addEventListener('pagehide', event => { left = !event.persisted; });
const drive = 'drive' in box.dataset;
const preview = roadLook && !drive;
let road;
const miles = () => preview || newRules(game.day, game.code, code);
const roadSay = say;
const unit = () => roadSay(miles() ? 'miles' : 'points');
function renameNotice(done = false) {
    if (!drive || !english) return;
    try {
        if (done) localStorage.setItem('abs-rare-driven', '1');
        if (!localStorage.getItem('abs-rare-arrival')) {
            const played = Object.keys(localStorage).some(key => /^abs-rare-(?:best|\d+)$/.test(key));
            localStorage.setItem('abs-rare-arrival', played ? 'returning' : 'new');
        }
        $('renamed').hidden = Boolean(localStorage.getItem('abs-rare-driven')) || localStorage.getItem('abs-rare-arrival') !== 'returning';
    } catch { $('renamed').hidden = true; }
}
const text = $('text');
const code = box.dataset.tongue || 'en';
const english = code === 'en';
const compact = smallRoad(code);
const home = english ? '/rare-spawn' : `/${code}/rare-spawn`;
const words = namesIn(english ? 'names' : `${code}/names`);
const traits = namesIn('traits');
const names = start => start.startsWith('@') ? traits(start.slice(1)) : words(start);
// What a language does its own way. English is in this script already, the others come as a file.
let rules;
const ROADS = import.meta.glob('../../../data/rare/abroad/road/*.json');
const GAMES = import.meta.glob('../../../data/rare/abroad/??/game.json');
const NEAR = import.meta.glob('../../../data/rare/abroad/??/near.json');
playIn(code);
let ladders = {}; // the examples of every question
let credits; // who took the photos: a long list, so it comes after everything on the first screen, or with the first question
function getCredits() {
    if (credits) return;
    credits = {};
    file('credits').then((all) => { credits = all; }).catch(() => {});
}
let today = dayNumber(Date.now());
let game; // { kind: 'day' or 'more' (with its code), questions, typed, picks: [{ name, looks, photo, points } or null] }
let dare = null; // what a friend got, from their link
let round = 0;
let clock = 0;
let drain = null;
let judging = false; // the names are on their way: the clock can't run out on somebody who was in time
let unknown = []; // what somebody typed in this round and our book doesn't have
const total = () => game.picks.reduce((sum, pick) => sum + (pick?.points || 0), 0);

// The switches choose the next round. The finished round keeps its own setting for sharing.
const skip = $('skip');
const untimed = { skipped: 'Skipped.', share: 'Rare Spawn: {sum} of {max}, no timer' };
let noTimer = false;
if (skip) {
    const key = english ? 'abs-rare-no-timer' : 'abs-rare-' + code + '-no-timer';
    const switches = box.querySelectorAll('[data-no-timer]');
    const note = $('untimed-note');
    const timed = note.textContent;
    function choose(on) {
        noTimer = on;
        for (const input of switches) input.checked = on;
        note.textContent = on ? note.dataset.untimedNote : timed;
    }
    try { choose(localStorage.getItem(key) === '1'); } catch { choose(false); }
    for (const input of switches) input.addEventListener('change', () => {
        choose(input.checked);
        try { localStorage.setItem(key, noTimer ? '1' : '0'); } catch { /* keep it for this page */ }
    });
    skip.addEventListener('click', () => {
        if (game.untimed && !judging && box.dataset.phase === 'ask') done(null);
    });
}

const talk = document.getElementById('ja-talk'), talkLine = box.querySelector('[data-talk]');
const comments = () => import('./ja-talk.js').then(m => m.openTalk(talk, today, talkLine));
// A busy phone hands over several moments at once, the newest last.
if (talk) new IntersectionObserver(entries => {
    if (entries[entries.length - 1].isIntersecting && !talk.hidden) comments().catch(() => toast(box.dataset.failed));
}, { rootMargin: '180px' }).observe(talk);

function view(name) {
    box.dataset.phase = name;
    for (const one of views) one.hidden = one.dataset.view !== name;
    if (name === 'start') renameNotice();
    if (drive && name === 'end' && miles()) renameNotice(true);
    road?.view(name, total(), ladders[game.questions[game.typed.length]], miles(), game.untimed);
    window.scrollTo(0, 0);
    document.querySelector('.screen')?.scrollTo(0, 0);
    if (talk) {
        talk.hidden = talkLine.hidden = name !== 'end' || game.kind !== 'day' || today !== dayNumber();
        if (talk.dataset.day && +talk.dataset.day !== today) talk.replaceChildren();
        // One of them stands under the buttons, so they come with the result. Without a connection the box tries again once it's in view.
        if (!talk.hidden) comments().catch(() => {});
        try { if (!talk.hidden && sessionStorage.getItem('abs:talk:' + today)) talk.scrollIntoView(); } catch { /* no draft */ }
    }
}

const tile = (pick) => `<li class="rs-${kindOf(pick?.points || 0).id}">${pick?.photo ? `<img src="${small(pick.photo)}" width="60" height="46" alt="" />` : ''}</li>`;
function ask() {
    const turn = game.typed.length;
    if (!turn && key && game.kind === 'day' && today === dayNumber() && previous(today)) countOnce('ja_back', today, measure);
    getCredits();
    if (game.kind === 'day' && turn === SIZE - 1) {
        preparePrizes();
        if (!pay) loadPay();
    }
    if (!turn) unknown = [];
    if (skip && !turn) {
        game.untimed = noTimer;
        if (game.untimed) measure('rare_untimed');
        $('clock').hidden = $('drain').hidden = game.untimed;
        skip.hidden = !game.untimed;
    }
    round++;
    judging = false;
    $('turn').textContent = say('{i} of {n}', { i: turn + 1, n: SIZE });
    [$('ask').textContent] = rules.askOf(game.questions[turn]);
    if (english && rules.TRAITS[game.questions[turn]]) traits(game.questions[turn]).catch(() => {});
    $('says').textContent = '';
    $('clock').textContent = SECONDS;
    $('clock').classList.remove('last');
    text.value = '';
    if (!road) $('slots').innerHTML = game.questions.map((_, at) => (at < turn ? tile(game.picks[at]) : `<li${at === turn ? ' class="now"' : ''}></li>`)).join('');
    view('ask');
    text.focus({ preventScroll: true }); // inside the tap, so a phone brings its keyboard
    sfx.whoosh();
    if (game.untimed) return;
    const ends = performance.now() + SECONDS * 1000;
    drain = $('drain').animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: SECONDS * 1000, fill: 'forwards' });
    let shown = SECONDS;
    clock = setInterval(() => {
        const left = Math.max(0, Math.ceil((ends - performance.now()) / 1000));
        if (!left && !judging) { done(null); return; }
        if (left === shown) return;
        shown = left;
        $('clock').textContent = left;
        if (left <= 5) { again($('clock'), 'last'); if (left) sfx.heartbeat(); }
    }, 100);
}

function no(words) {
    $('says').textContent = words;
    again($('box'), 'no');
    sfx.error();
    text.select();
}
// The best-known animals a question turns down, and why: "サカタザメはエイの仲間。" Otherwise people think we don't know them.
let near = {};
const why = (id, names = []) => id.split('+').flatMap((part) => names.map((name) => near[part]?.[name])).find(Boolean);
const not = (is) => (is === 'pig' ? say('No pigs in this one. Try another.') : is === 'human' ? say('nice try.') : is === 'unknown' ? say('We don’t know that one. Try another.') : '');
// (in the other languages a file holds a whole letter: it's read while somebody still types)
const whenIdle = window.requestIdleCallback || ((work) => setTimeout(work, 200));
const editing = code === 'ja' && japaneseInput(text, text.form.querySelector('button[type="submit"]'));
text.addEventListener('input', event => {
    if (editing && editing(event)) return;
    for (const start of rules.filesFor(text.value, game.questions[game.typed.length])) names(start).then((file) => { if (!english) whenIdle(() => rules.bookOf(file)); }).catch(() => {});
});
box.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (editing && editing(event)) return;
    const typed = text.value.trim();
    const id = game.questions[game.typed.length];
    const starts = rules.filesFor(typed, id);
    const mine = round;
    if (!starts.length || judging) return;
    const attempt = ++tries;
    let got = null;
    let book;
    judging = true; // what is sent before the time is up counts, also on a slow connection
    // A connection that dropped for a moment gets a second chance before anybody has to press again.
    for (let go = 0; go < 2 && !got; go += 1) {
        if (go) await new Promise((resolve) => setTimeout(resolve, 700));
        try { book = rules.bookOf(...await Promise.all(starts.map(names))); got = rules.judge(id, typed, book, miles() || (english && !game.code && game.day >= rules.plan.repeatFrom)); } catch { /* no connection */ }
    }
    if (got?.is === 'unknown' && code === 'ja') {
        try { got = await (await import('./ja-sound.js')).hear(typed, id, rules, names) || got; } catch { /* no connection: then we don't know it */ }
    }
    if (mine !== round || left || !box.isConnected) return;
    judging = false;
    if (!got) no(say('No connection. Tap {go} again.', { go: say('Go') }));
    else if (got.is === 'clue') no(roadSay('Try the name of an animal.'));
    else if (got.is !== 'yes') {
        if (got.is === 'unknown') {
            unknown.push(typed);
            if (compact && game.kind !== 'past') {
                const now = game;
                import('../lib/ja-gaps.mjs').then(({ keepGap }) => keepGap(now, code === 'ar' ? rules.clean(typed) : rules.writtenKana(typed), code)).catch(() => { /* no connection: one missed name less to read */ });
            }
            if (code === 'ja' && attempt !== tries) return;
        }
        no((english && rules.james(id, typed, book)) || not(got.is) || why(id, got.of) || rules.askOf(id)[1]);
        if (got.is === 'unknown' && code === 'ja') offerNear(typed, id, book);
    }
    else if (game.picks.some(pick => (pick?.hiddenId || pick?.name) === (got.hiddenId || got.name))) no(say('You had that one already.'));
    else done(got, typed);
});

// The nearest animal we do know, in Japanese: one tap sends it like a typed name.
let tries = 0;
// An edit, including kana composition, retires both visible and in-flight suggestions.
if (code === 'ja') text.addEventListener('input', () => {
    tries++;
    if ($('says').querySelector('.rs-offer')) $('says').replaceChildren();
});
function offerNear(typed, id, book) {
    const mine = round, now = tries;
    const fresh = () => mine === round && now === tries && !judging && !left && text.value.trim() === typed;
    const had = (one) => game.picks.some(pick => (pick?.hiddenId || pick?.name) === (one.hiddenId || one.name));
    import('./ja-offer.js').then(({ offer }) => offer({
        typed, id, rules, book, names, says: $('says'), used: had,
        fresh,
        seen: () => measure('ja_offer'),
        take(name) {
            if (!fresh()) return;
            measure('ja_offer_take');
            text.value = name;
            box.querySelector('form').requestSubmit();
        }
    })).catch(() => { /* no connection: the line above says it already */ });
}

// got: { name, looks, photo, points }, or null on a skip or timeout
function done(got, typed = null) {
    if (road && miles() && got) got = { ...got, points: road.milesOf(got.looks) };
    clearInterval(clock);
    drain?.cancel();
    const mine = ++round;
    const points = got ? got.points : 0;
    if (!game.typed.length && game.kind !== 'past') measure('rare_start', { game: game.kind, ...(!english && { tongue: code }) });
    game.typed.push(typed);
    game.picks.push(got && { name: got.name, looks: got.looks, photo: got.photo, points, ...(got.hiddenId && { hiddenId: got.hiddenId }) });
    if (game.kind === 'day') keepGame(today, game);
    text.blur();
    if (road) {
        const turn = game.typed.length - 1;
        view('show');
        return road.drive(got, total(), ladders[game.questions[turn]], turn + today, credits[got?.photo]);
    }
    const card = $('card');
    card.classList.toggle('bare', !got?.photo);
    if (got?.photo) $('photo').src = photo(got.photo); else $('photo').removeAttribute('src');
    write($('name'), got ? shown(got) : game.untimed ? say(untimed.skipped) : say('{s} seconds, zero animals.', { s: SECONDS }));
    for (const part of ['line', 'looks', 'ladder', 'credit']) $(part).hidden = true;
    $('next').textContent = say(finished(game) ? 'See my score' : 'Next');
    $('next').closest('p').hidden = true;
    view('show');
    again(card, 'in');
    climb({ card, number: $('points'), kind: $('kind'), nameOf: rules.kindName }, points, () => mine === round).then(() => { if (mine === round) after(got); });
}

// (an animal without a page of its own in this language was looked up by nobody)
const looked = ({ looks, as }) => (looks === null ? say('Wikipedia has no page about it') : say('{looks} look-ups on Wikipedia in November', { looks: `<b>${count(looks)}</b>` })) + (as ? ` (${esc(as)})` : '');
function after(got) {
    const turn = game.typed.length - 1;
    $('line').textContent = got ? rules.lineFor(kindOf(got.points).id, got.name, turn + today) : say('next one. type anything.');
    $('looks').innerHTML = got ? looked(got) : '';
    const steps = (ladders[game.questions[turn]] || []).map(([name, looks, image]) => ({ name, looks, photo: image, points: rules.pointsOf(looks) })).filter(({ name }) => name !== got?.name);
    if (got) steps.push(got);
    steps.sort((a, b) => a.points - b.points || b.looks - a.looks);
    $('ladder').innerHTML = steps.map((step, place) => `<li class="rs-${kindOf(step.points).id}${step === got ? ' you' : ''}" style="--i:${place}">${step.photo ? `<img src="${small(step.photo)}" width="46" height="36" alt="" />` : '<span></span>'}<span>${step === got ? say('You: {name}', { name: esc(step.name) }) : esc(step.name)}</span><strong>+${step.points}</strong></li>`).join('');
    const credit = got?.photo && credits[got.photo];
    $('credit').innerHTML = credit ? say('Photo: {name}', { name: `<a href="https://commons.wikimedia.org/wiki/${encodeURIComponent(credit[2].replace(/ /g, '_'))}" target="_blank" rel="noopener">${esc(credit[0])}</a>, ${esc(credit[1])}` }) : '';
    for (const part of ['line', 'looks', 'ladder', 'credit']) $(part).hidden = false;
    $('next').closest('p').hidden = false;
}

/* ---------------------------------------------------------------- the score */

const payment = {
    root: box,
    today: () => today,
    finishedOn,
    markSaved: (days) => { for (const day of days) keepGame(day, { ...savedGame(day), saved: true }); },
    // The account's own game for today takes the place of the one on this device.
    take({ day, typed, picks }) {
        keepGame(day, { typed, picks: picks.map((pick) => pick && { name: pick[0], points: pick[1], photo: pick[2] }), saved: true });
        if (game?.kind === 'day' && ['start', 'end'].includes(box.dataset.phase)) open();
    }
};
let pay;
let paying;
function loadPay() {
    paying ||= import('./rare-pay.js').then(({ makeRarePay }) => {
        if (box.isConnected) pay = makeRarePay(payment);
    }).catch(() => { paying = null; });
    return paying;
}

// Friends who play this every day in one table. It is the same league as in Extreme Diff, with a table for each of the two games.
const KIND = Object.fromEntries(KINDS.map(({ id }) => [id[0], `rs-${id}`]));
let roster = new Map(); // the animals beside the names
let league = { intro() {}, over() {} };
const friends = {
    root: box,
    today: () => today,
    animalOf: (slug) => roster.get(slug),
    animalNamed: (name) => [...roster.values()].find(({ n }) => n === name),
    finished: () => { const mine = finishedOn(today); return mine && { ...mine, score: mine.points }; },
    game: {
        kind: 'rare', seen: 'rare', event: 'rare_league', home: '/rare-spawn', at: '/rare-spawn/',
        screens: ['start', 'end'],
        number: (day) => numberOf(day, rules.plan) - 1,
        send: ({ day, typed }) => ({ day, typed }),
        grades: ({ kinds }) => kinds,
        looks: (kinds) => [...kinds].map((letter) => KIND[letter] || ''),
        invite: (name) => `${TITLE}: name an animal nobody else thinks of. Seven questions a day, the same for all of us. Get into “${name}” and beat me.`,
        query: () => ''
    }
};
for (const sheet of box.querySelectorAll('dialog')) sheet.addEventListener('click', (event) => { if (event.target === sheet || event.target.closest('[data-close]')) sheet.close(); });

// fresh: they just finished it, so the number runs up
function end(fresh = false) {
    const mine = ++round;
    const sum = total();
    const day = game.kind === 'day';
    box.dataset.sum = sum;
    if (key) news.textContent = day && today === dayNumber() ? news.dataset.midnight : original;
    if (compact) {
        if (day && today === dayNumber(Date.now()) && finishedOn(today)) box.dataset.rankDay = today;
        else delete box.dataset.rankDay;
    }
    $('verdict').textContent = rules.verdict(sum);
    $('more').textContent = another;
    if (preview) { view('end'); return road.end(game.picks, sum, dare?.code === game.code && dare.points); }
    if (!road) $('tiles').innerHTML = game.picks.map((pick, place) => `<li class="rs-${kindOf(pick?.points || 0).id}" style="--i:${place}">${pick?.photo ? `<img src="${photo(pick.photo)}" width="160" height="145" alt="" />` : '<i></i>'}<b>${esc(pick?.name || say('Nothing'))}</b><strong>+${pick?.points || 0}</strong></li>`).join('');
    box.querySelector('.rs-end').classList.toggle('rs-round', !day);
    if (!endless) $('today').hidden = day;
    $('dared').hidden = !dare || (game.code ? dare.code !== game.code : dare.day !== game.day);
    const showBest = (Boolean(game.code) || (compact && day)) && !game.untimed;
    $('best').hidden = !showBest;
    if (showBest) {
        const { best, before } = keepBest(sum);
        $('best').textContent = sum > before && before ? say('Your best round so far.') : say('Your best: {best}', { best });
    }
    $('best').toggleAttribute('data-note', Boolean(game.untimed && drive));
    if (game.untimed && drive) {
        $('best').hidden = false;
        $('best').textContent = roadSay('No timer. This round doesn’t count for your best.');
    }
    if (dare) $('dared').textContent = sum > dare.points ? say('You beat your friend, {a} to {b}.', { a: sum, b: dare.points }) : sum === dare.points ? say('The same as your friend: {a}.', { a: sum }) : say('Your friend had {b}.', { b: dare.points });
    if (drive && !$('dared').hidden && !game.untimed) $('best').hidden = true;
    drawUntil();
    drawThree();
    view('end');
    if (answers) showAnswers();
    if (road) road.end(game.picks, sum);
    const top = code === 'ja' && !game.untimed ? topOf(sum, JA_KM) : 0;
    if ($('top')) { $('top').hidden = !top; $('top').textContent = `今のところ上位${top}%`; }
    offerMissing();
    if (drive && compact) {
        const [rarest] = game.picks.filter(Boolean).sort((a, b) => b.points - a.points || (a.looks || 0) - (b.looks || 0));
        const result = { no: game.code ? null : numberOf(game.day, rules.plan), sum, max: SIZE * 100, signs: signsForGame(), verdict: rules.verdict(sum), rarest, top,
            // Ordinary extra posts can name an answer. A daily round or a replay must not.
            challenge: !game.code || dare?.code === game.code ? driveChallenge(sum) : '', untimed: game.untimed };
        import('./post-on-x.js').then(({ offerRarePost }) => {
            if (round === mine) offerRarePost($('share'), result, code);
        }).catch(() => { /* The regular share button works offline. */ });
    }
    $('total').textContent = sum;
    if (!day) pay?.hide();
    else if (pay) pay.show(fresh);
    else loadPay().then(() => { if (mine === round) pay?.show(fresh); });
    if (game.kind !== 'past') gameLink($('verdict'), {
        game: 'rare', d: today, code: game.code, tongue: code, typed: game.typed, ...(drive && game.untimed && { untimed: true })
    }, game.picks, fresh);
    league.over(day);
    if (!fresh) return;
    if (game.kind !== 'past') measure('rare_finish', { points: sum, game: game.kind, ...(!english && { tongue: code }) },
        compact && saidWord(game, location.pathname));
    if (compact && game.kind !== 'past' && !game.untimed) measure(code + '_km' + stepOfKm(sum));
    sfx.win();
    if (sum >= 420) sfx.roar();
    if (still || road) return;
    $('total').textContent = 0;
    const start = performance.now();
    const step = (time) => {
        if (mine !== round) return;
        const part = Math.min(1, Math.max(0, time - start) / 900);
        $('total').textContent = Math.round(sum * (1 - (1 - part) ** 3));
        if (part < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}
box.querySelector('[data-follow]')?.addEventListener('click', () => measure(code + '_follow', { tongue: code }));
// What makes players write to us is an animal we don't have. So the end of the round offers the reply under our film on X, with the name in
// it. The longest one: a short one is mostly a slip of the finger.
function offerMissing() {
    const place = $('missing');
    if (!place) return;
    const [name] = (code === 'ar' ? game.gaps || [] : unknown).filter((one) => one.length > 2 && one.length <= 20).sort((a, b) => b.length - a.length);
    place.hidden = !name;
    if (!name) return;
    const link = place.querySelector('a');
    const words = code === 'ar' ? name : `「${name}」がいない！`;
    link.style.setProperty('--long', words.length + 1);
    link.querySelector('span').textContent = words;
    link.href = `https://x.com/intent/tweet?in_reply_to=${place.dataset.missing}&text=${encodeURIComponent(code === 'ar' ? words : words + ' #初耳アニマル')}`;
}
if (compact) {
    for (const name of [code + '_missing', ...(code === 'ja' ? ['ja_offer', 'ja_offer_take', 'ja_key', 'ja_back'] : []), ...Array.from({ length: STEPS }, (_, i) => code + '_km' + i)]) COUNTED.add(name);
    $('missing')?.querySelector('a').addEventListener('click', () => measure(code + '_missing'));
}
const key = $('key'), news = $('midnight'), original = news?.textContent;
const answers = import.meta.env.PUBLIC_ABS_VIP === 'on' && $('answers');
let seen;
function showAnswers() {
    const skip = answers.dataset.answers.split(' ');
    answers.hidden = game.questions.filter(id => !skip.includes(id)).length < 4;
    if (answers.hidden) return;
    scoreVisitor.then(user => {
        try { answers.lastElementChild.hidden = Boolean(user?.vip || localStorage.getItem('abs:answer-look')); } catch { /* no storage */ }
    });
    if (!seen && typeof IntersectionObserver !== 'undefined') {
        COUNTED.add('ja_ans_seen');
        seen = new IntersectionObserver(entries => {
            if (entries.some(e => e.isIntersecting)) countOnce('ja_ans_seen', dayNumber(), measure);
        });
        seen.observe(answers);
    }
}
async function checkAnswers(returning = false) {
    const mine = round;
    const here = () => returning ? location.hash === '#answers' && ['start', 'end'].includes(box.dataset.phase) : mine === round;
    try {
        const { showRound } = await import('./ja-round.js');
        if (here()) await showRound(answers, rules, returning ? null : game, here);
    } catch { toast(box.dataset.failed); }
}
if (answers) answers.addEventListener('click', () => checkAnswers());
const previous = day => previousDrive(day, rules.plan.first, savedGame);
// Recheck after both downloads, even if the date, URL or the device's save changed while they were loading.
function review() {
    const day = dayNumber(), past = previous(day);
    if (past) return { past, rules, ids: questionsOn(past.day, rules.plan), done: finished(savedGame(day)) };
}
let earlyKey = false;
key?.addEventListener('click', async () => {
    if (!rules) { earlyKey = true; return; }
    try {
        const { showKey } = await import('./ja-key.js');
        if (await showKey(box, $, review)) countOnce('ja_key', dayNumber(), measure);
    } catch { toast(box.dataset.failed); }
});
const another = $('more').textContent;
const late = () => !endless && dayNumber(Date.now()) !== today;
// At midnight the start screen turns to the new day by itself. A result stays as long as somebody looks at it: the button below leads on,
// and whoever comes back to the page later finds the new day.
function drawUntil(back) {
    if (!game || preview) return;
    const { phase } = box.dataset;
    $('until').hidden = game.kind !== 'day' || late();
    if (endless) return;
    if (late() && (phase === 'start' || (back && phase === 'end'))) { open(); return; }
    if (late()) $('more').textContent = say('Play today’s {n}', { n: SIZE });
    $('until').textContent = say('The next {n} come in {time}', { n: SIZE, time: until(Date.now()) });
}
setInterval(drawUntil, 20000);
document.addEventListener('visibilitychange', () => document.hidden || drawUntil(true));

const SIGNS = { common: '⬜', uncommon: '🟩', rare: '🟦', epic: '🟪', legendary: '🟨' };
// A completed drive keeps its own day or dealt code, even when replayed later.
function driveChallenge(sum) {
    return (game.code ? '/unlimited' : '') + '#beat-' + sum + '-' + (game.code || game.day);
}
function signsForGame() {
    return game.picks.map(pick => pick ? SIGNS[(miles() ? road.kindOf : kindOf)(pick.points).id] : '⬛').join('');
}
$('share').addEventListener('click', async () => {
    const sum = total();
    const day = game.kind === 'day';
    const signs = signsForGame();
    const what = day
        ? say('Rare Spawn No. {no}: {sum} of {max}', { no: numberOf(today, rules.plan), sum, max: SIZE * 100 })
        : say(game.untimed ? untimed.share : 'Rare Spawn: {sum} of {max}', { sum, max: SIZE * 100 });
    const whole = { text: `${what}\n${signs}\n${say(day ? 'Can you beat it?' : 'Same questions for you. Can you beat it?')}`, url: `${location.origin}${home}${day ? `#beat-${sum}-${today}` : `/unlimited#beat-${sum}-${game.code}`}` };
    if (drive) {
        const label = game.code ? roadSay(TITLE) : roadSay('{title} No. {no}', { title: roadSay(TITLE), no: numberOf(game.day, rules.plan) });
        const note = game.untimed ? roadSay(', no timer (doesn’t count for my best)') : '';
        whole.text = roadSay('{label}: {sum} of {max} {unit}', { label, sum, max: SIZE * 100, unit: unit() }) + note + '\n' + signs + '\n' + say('Can you beat it?');
        whole.url = location.origin + home + driveChallenge(sum);
    }
    if (preview) Object.assign(whole, { text: road.share(sum, signs), url: `${location.origin}${location.pathname}#beat-${sum}-${game.code}` });
    measure('share', { content_type: day ? 'rare_spawn' : 'rare_spawn_more' });
    try { await navigator.share(whole); return; } catch (error) { if (error?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${whole.text}\n${whole.url}`); toast(say('Copied. Paste it to a friend.')); } catch { toast(road ? whole.text.split('\n')[0] : whole.text); }
});

$('live')?.addEventListener('click', () => measure('rare_live'));

/* ---------------------------------------------------------------- which game */

// Seven more, as often as they like
const deal = (round = newRound(today, rules.plan, drive)) => { game = { kind: 'more', code: round, questions: roundOf(round, rules.plan), typed: [], picks: [] }; };
const right = (points) => Number(points) >= (drive ? 0 : 1) && Number(points) <= SIZE * 100;
// /rare-spawn/unlimited: one round after the other. A friend's link has the code of theirs, so both get the same questions.
function openEndless() {
    // A new friend link can replace a question while its timer or lookup is still running.
    clearInterval(clock);
    drain?.cancel();
    round++;
    const [, points, theirs] = new RegExp(`^#beat-(\\d{1,3})-(${drive ? CODE + '|' + ROAD_CODE : CODE})$`).exec(location.hash) || [];
    dare = right(points) ? { points: Number(points), code: theirs } : null;
    deal(dare?.code);
    pay?.hide();
    $('dare').hidden = !dare;
    if (dare) $('dare').textContent = road ? roadSay('A friend got {points} {unit} with the same questions. Beat that.', { ...dare, unit: unit() }) : say('A friend got {points} with the same questions. Beat that.', dare);
    view('start');
    if (drive) league.intro();
}
function open() {
    today = dayNumber(Date.now());
    if (endless) { openEndless(); return; }
    clearInterval(clock);
    drain?.cancel();
    round++;
    if (key) {
        const past = previous(today);
        key.hidden = !past;
        if (past) key.textContent = say(past.title);
        if (earlyKey && past) key.click();
        earlyKey = false;
    }
    const kept = savedGame(today);
    game = { kind: 'day', day: today, questions: questionsOn(today, rules.plan), typed: [...kept.typed], picks: [...kept.picks] };
    const [, points, day] = /^#beat-(\d{1,3})-(\d{1,4})$/.exec(location.hash) || [];
    dare = right(points) ? { points: Number(points), day: Number(day) } : null;
    if (drive) {
        // Nobody plays the same seven twice: whoever finished that day gets today's.
        if (dare && (dare.day > today || dare.day < rules.plan.first || (dare.day < today && finished(savedGame(dare.day))))) dare = null;
        if (dare && dare.day < today) {
            // A past dare is practice. Never replace today's save or pay for a second day.
            game = { kind: 'past', day: dare.day, questions: questionsOn(dare.day, rules.plan), typed: [], picks: [] };
        }
        $('number').textContent = numberOf(game.day, rules.plan);
        $('label').textContent = roadSay(game.kind === 'past' ? 'Friend’s 7' : 'Today’s 7');
    }
    if (finished(game)) { end(); return; }
    pay?.hide();
    $('dare').hidden = !dare;
    if (dare) $('dare').textContent = drive ? roadSay('A friend got {points} {unit}. Beat that.', { ...dare, unit: unit() }) : say(dare.day === today ? 'A friend got {points} today. Beat that.' : 'A friend got {points}. Beat that.', dare);
    $('play').textContent = game.typed.length ? say('Go on with question {i}', { i: game.typed.length + 1 }) : drive ? roadSay('Drive') : say('Play today’s {n}', { n: SIZE });
    view('start');
    league.intro();
}
// In another language the game waits for its words. Somebody who is quicker starts as soon as they are here.
let ready = english && !roadLook;
let early = false;
let retryAfter = null;
$('play').addEventListener('click', () => {
    if (ready) ask();
    else if (retryAfter === null) early = true;
    else if (!left && box.isConnected && performance.now() >= retryAfter) {
        // A tap rules out automatic recovery. Let the player retry once per tap burst, keeping the URL and form guards.
        retryAfter = performance.now() + 1000;
        freshPage();
    }
});
$('next').addEventListener('click', () => { if (finished(game)) end(true); else ask(); });
function toToday() {
    if (drive && dare && dare.day !== today) history.replaceState(null, '', location.pathname + location.search);
    open();
}
$('more').addEventListener('click', () => {
    if (late()) { toToday(); return; }
    deal();
    ask();
});
if (!endless) $('today').addEventListener('click', toToday);
addEventListener('hashchange', () => { if (ready && (!drive || location.hash !== '#languages')) open(); });
if (english && !preview) {
    // The same game in the language of this browser, for whoever comes to the English one
    const own = $('tongue-ways')?.querySelector(`[lang="${(navigator.languages?.[0] || navigator.language || '').slice(0, 2).toLowerCase()}"]`);
    if (own) { own.hidden = false; own.parentNode.hidden = false; }
}
// The English entry supplies its dependencies synchronously, as before.
export function playEnglish(plan, daily, makeLeague, makeRarePay) {
    rules = { ...daily, plan, askOf: id => daily.ASKS[id] };
    if (!preview) {
        pay = makeRarePay(payment);
        league = makeLeague(friends);
    }
    if (!roadLook) { open(); return; }
    import('./rare-road.js').then(({ makeRoad }) => {
        if (left || !box.isConnected) return;
        road = makeRoad(box, $, getCredits);
        if (preview) rules.plan = { ...plan, dealt: plan.days.slice(plan.repeatFrom - plan.first) };
        ready = true;
        open();
        if (early && box.dataset.phase === 'start') ask();
    }).catch(() => { if (!left && box.isConnected) toast(say('No connection. Refresh the page.')); });
}

if (!english) {
    Promise.all([
        GAMES[`../../../data/rare/abroad/${code}/game.json`](), import('../lib/rare-abroad.mjs'),
        roadLook && import('./rare-road.js'), roadLook && ROADS[`../../../data/rare/abroad/road/${code}.json`]()
    ]).then(([{ default: own }, { makeTongue }, scene, words]) => {
        if (left || !box.isConnected) return;
        speak(code, { lines: scene ? { ...own.lines, ...words.default } : own.lines });
        translateDays(say);
        // A link can reach someone before this language's first daily set. Only unlimited rounds are playable then.
        if (!endless && dayNumber(Date.now()) < own.plan.first) {
            if (scene) scene.makeRoad(box, $, getCredits, makeTongue(code, own, own.count)).view('start', 0);
            $('play').textContent = say('Unlimited');
            $('play').addEventListener('click', () => location.assign(`${home}/unlimited`));
            if (early) $('play').click();
            return;
        }
        rules = { ...makeTongue(code, own, own.count), plan: own.plan };
        if (scene) road = scene.makeRoad(box, $, getCredits, rules);
        // A signed-in player may already have finished elsewhere. Guests only need
        // the reward panel at the end, and unlimited trips never pay a daily reward.
        if (!scene) loadPay();
        else if (!endless) scoreVisitor.then(user => { if (user) loadPay(); });
        ready = true;
        open();
        if (answers && location.hash === '#answers') checkAnswers(true);
        if (early && box.dataset.phase === 'start') ask();
        NEAR[`../../../data/rare/abroad/${code}/near.json`]?.().then((file) => { near = file.default; }).catch(() => {});
    }).catch(() => {
        if (left || !box.isConnected) return;
        // The translation file itself may have failed.
        const retry = code === 'ar' ? 'حاول مرة أخرى' : code === 'ja' ? 'もう一度' : '';
        if (!ready && retry) {
            retryAfter = 0;
            $('play').textContent = retry;
        }
        toast(box.dataset.failed);
    });
    if (code === 'ru') import('./tongue-ru.js').catch(() => {});
    if (code === 'pl' || code === 'tr') import('./tongue-pl.js').catch(() => {}); // letters the site's fonts don't bring along
}
file(english ? 'ladders' : `${code}/ladders`).then((all) => { ladders = all; }).catch(() => {});
if (!roadLook) { if (document.readyState === 'complete') getCredits(); else addEventListener('load', getCredits, { once: true }); }
// (the tables and "Play with friends" need the animals' pictures, so they come a moment later)
if (english && !preview) loadAnimalIndex().then((all) => {
    if (left || !all.length || !box.isConnected) return;
    roster = new Map(all.map((animal) => [animal.s, animal]));
    if (!ready) return;
    if (box.dataset.phase === 'start') league.intro(); else if (box.dataset.phase === 'end') league.over(game.kind === 'day');
});
