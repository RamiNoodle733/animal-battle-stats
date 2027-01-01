// Way Too Close (/guess-the-animal; components/ZoomGame.astro): guess the animal from a zoomed in photo. Every wrong guess takes the camera
// one step back. The files of a photo are the same picture, each a bit wider than the one before, so the camera moves without a jump: the
// wider one lies under the closer one, and both grow or shrink around the same point.
import { COUNTED } from '../lib/counted.mjs';
import { NEVER_OURS } from '../lib/extreme-diff.mjs';
import { named, say as t, speak } from '../lib/tongue.mjs';
import { gameLink } from './game-link.js';
import { inPhrases } from './ja-phrases.js';
import photos from '../../../data/zoom.json';
import { CODE, unhide } from '../lib/again.mjs';
import { FULL, LOOKS, PHOTOS, WORTH, closeGuess, verdict, fileOf, keep, kept, newRound, roundFrom, roundOf } from '../lib/zoom.mjs';
import { measure } from './analytics.js';
import { drawThree } from './daily-three.js';
import { makePicker } from './extreme-diff-picker.js';
import { still } from './extreme-diff-show.js';
import { sfx } from './sfx.js';
import { escapeHtml as esc, loadAnimalIndex } from './site.js';

const root = document.querySelector('[data-zoom]');
const $ = (name) => root.querySelector(`[data-${name}]`);
const ja = root.dataset.arrival === 'ja_zoom';
const language = ja ? { tongue: 'ja' } : {};
if (ja) COUNTED.add('zoom_start_ja').add('zoom_finish_ja');
const HOME = ja ? '/ja/guess-the-animal' : '/guess-the-animal';
let general;
const pause = (ms) => new Promise((done) => setTimeout(done, still ? 0 : ms));
const count = (list) => list.reduce((sum, points) => sum + points, 0);

let animals = new Map();
const game = { code: '', look: 0, tries: [], got: [], seen: [], best: 0, ...kept() };
let round = [];
let photo = null; // the one that is up
let dare = null; // a friend's round: { code, points }
let turn = 0; // goes up with every photo, so whatever still runs for the last one knows it is over

/* ---------------------------------------------------------------- the camera */

let looks = []; // the <img> of every look that was needed so far
let z = 1; // look 1 is the closest. Between two looks both are there.
function load(look) {
    if (look > LOOKS || !photo) return Promise.resolve();
    if (!looks[look]) {
        const image = new Image(800, 600);
        image.alt = '';
        image.decoding = 'async';
        image.style.zIndex = LOOKS - look;
        image.src = fileOf(photo, look);
        image.hidden = true;
        looks[look] = image;
        $('view').append(image);
    }
    return looks[look].decode().catch(() => {});
}
function camera(to) {
    z = to;
    const near = Math.floor(z + 1e-6);
    looks.forEach((image, look) => {
        image.hidden = !(look === near || (look === near + 1 && z - near > 1e-3));
        if (!image.hidden) image.style.transform = `scale(${photo.r ** (look - z)})`;
    });
}
// Back to a wider look. Slow at both ends, like a hand on a real camera.
function back(to, ms) {
    const [from, now, start] = [z, turn, performance.now()];
    if (still) { camera(to); return Promise.resolve(); }
    return new Promise((done) => {
        const step = (time) => {
            if (now !== turn) { done(); return; }
            const part = Math.min(1, Math.max(0, time - start) / ms);
            camera(from + (to - from) * (part < .5 ? 2 * part * part : 1 - (2 - 2 * part) ** 2 / 2));
            if (part < 1) requestAnimationFrame(step); else done();
        };
        requestAnimationFrame(step);
    });
}

/* ---------------------------------------------------------------- one photo */

// Its button takes the camera back without a guess. It has to come before the picker's own, which would send a random animal.
$('panic').addEventListener('click', (event) => { event.stopImmediatePropagation(); if (root.dataset.phase === 'ask') answer(null); });
const picker = makePicker(root, {
    blocked: (slug) => (game.tries.includes(slug) ? t('Not this one') : ''),
    look: () => {},
    pick: (slug) => answer(slug),
    hint: () => (game.got.length || game.tries.length ? '' : t('Every wrong guess zooms out a little.'))
});
const a = (name) => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;

function draw() {
    $('count').textContent = t('Photo {n} of {total}', { n: Math.min(PHOTOS, game.got.length + 1), total: PHOTOS });
    $('worth').textContent = '+' + (ja ? t('{sum} points', { sum: WORTH[game.look] }) : WORTH[game.look]);
    $('look').textContent = game.look + 1 < LOOKS ? t('Look {n} of {total}', { n: game.look + 1, total: LOOKS }) : t('Last look');
    $('panic').textContent = t(game.look + 1 < LOOKS ? 'Zoom out' : 'Give up');
    const wrong = game.tries.filter(slug => slug && animals.has(slug));
    $('tries').innerHTML = wrong.map((slug) => `<li>${esc(animals.get(slug)?.n || '')}</li>`).join('');
    $('tries').hidden = !wrong.length;
}
function tell(words, near = false) {
    if (ja) inPhrases($('tell'), words);
    else $('tell').textContent = words;
    $('tell').classList.toggle('near', near);
}
function ask() {
    root.dataset.phase = 'ask';
    $('pick').hidden = false;
    $('found').hidden = true;
    $('end').hidden = true;
    if (!ja) $('score-offer').hidden = true;
    draw();
    picker.open(t('Type any animal'), { focus: !picker.touch() });
}
async function up() {
    turn += 1;
    const now = turn;
    photo = { ...round[game.got.length] };
    photo.who = animals.get(unhide(photo.id));
    $('view').replaceChildren();
    looks = [];
    $('view').style.setProperty('--x', `${photo.x * 100}%`);
    $('view').style.setProperty('--y', `${photo.y * 100}%`);
    if (!game.seen.includes(photo.id)) game.seen = [...game.seen, photo.id].slice(-100);
    root.dataset.phase = 'load';
    tell(t('What animal is this?'));
    const first = load(game.look + 1);
    camera(game.look + 1); // on its way: it shows as it comes
    ask();
    await first;
    if (now === turn) load(game.look + 2);
}
async function answer(slug) {
    const now = turn;
    if (!game.got.length && !game.tries.length) measure('zoom_start', { game: dare ? 'friend' : 'own', ...language });
    root.dataset.phase = 'move';
    game.tries = [...game.tries, slug];
    const { who } = photo;
    if (slug === who.s) { over(WORTH[game.look]); return; }
    if (game.look + 1 >= LOOKS) { over(0); return; }
    game.look += 1;
    keep(game);
    draw();
    const guess = animals.get(slug);
    const close = closeGuess(who, guess, general, t);
    tell(close || (guess ? t('Not {animal}. What is it?', { animal: ja ? guess.n : a(guess.n) }) : t('What animal is this?')), Boolean(close));
    $('heard').textContent = $('tell').textContent;
    if (slug) sfx.error();
    await Promise.race([load(game.look + 1), pause(4000)]);
    if (now !== turn) return;
    sfx.whoosh();
    $('worth').classList.remove('drop');
    void $('worth').offsetWidth;
    $('worth').classList.add('drop');
    load(game.look + 2);
    await back(game.look + 1, 750);
    if (now === turn) ask();
}
// Found, or nobody knew: the camera goes all the way back, and the animal gets its name.
async function over(points) {
    const now = turn;
    const { who, id } = photo;
    const at = game.look + 1;
    game.got = [...game.got, points];
    Object.assign(game, { look: 0, tries: [] });
    if (game.got.length === PHOTOS) game.best = Math.max(game.best || 0, count(game.got));
    keep(game);
    picker.close();
    $('pick').hidden = true;
    picker.toTop();
    if (points) sfx.hit(); else sfx.lose();
    if (at < LOOKS) {
        for (let look = at + 1; look <= LOOKS; look += 1) load(look);
        await Promise.race([Promise.all(looks.map((image) => image?.decode().catch(() => {}))), pause(2500)]);
        if (now !== turn) return;
        sfx.whoosh();
        await back(LOOKS, 500 + 190 * (LOOKS - at));
        if (now !== turn) return;
    }
    root.dataset.phase = 'found';
    $('found').hidden = false;
    $('name').textContent = who.n;
    $('says').textContent = t(!points ? 'It got away. +0' : at === 1 ? 'First look! +{points}' : 'Got it on look {n}. +{points}', { n: at, points });
    $('says').classList.toggle('none', !points);
    $('next').textContent = t(game.got.length < PHOTOS ? 'Next photo' : 'See your score');
    $('beat').href = `${ja ? '/ja' : ''}/extreme-diff#${who.s}`;
    $('credit').textContent = '';
    if (points) sfx.win();
    $('name').focus({ preventScroll: true });
    if (game.got.length < PHOTOS) new Image().src = fileOf(round[game.got.length], 1);
    const [by, license, terms, source] = (await credits())[id] || [];
    if (now !== turn || !by) return;
    const link = (words, url) => (url ? `<a href="${esc(url)}" rel="noopener" target="_blank">${esc(words)}</a>` : esc(words));
    $('credit').innerHTML = t('Photo: {by}, {license}, cropped', { by: link(by, source), license: link(license, terms) });
}
let asked = null;
const credits = () => {
    asked ||= fetch('/data/zoom-credits.json').then((response) => response.json()).catch(() => { asked = null; return {}; });
    return asked;
};

/* ---------------------------------------------------------------- a round */

const sign = (points) => (points >= 80 ? '🟩' : points >= 40 ? '🟨' : points ? '🟧' : '⬛');

function finish(fresh) {
    turn += 1;
    const sum = count(game.got);
    root.dataset.phase = 'end';
    picker.close();
    for (const name of ['pick', 'found']) $(name).hidden = true;
    $('end').hidden = false;
    $('count').textContent = '';
    $('total').textContent = sum;
    $('line').textContent = t(verdict(sum));
    $('best').textContent = t(sum < game.best ? 'Your best round: {best}' : 'That’s your best round.', { best: game.best });
    const theirs = dare?.code === game.code ? dare.points : null;
    $('dare').hidden = true;
    $('dared').hidden = theirs === null;
    if (theirs !== null) $('dared').textContent = t(sum > theirs ? 'You beat your friend, {sum} to {points}.' : sum === theirs ? 'The same as your friend: {sum}.' : 'Your friend got {points}.', { sum, points: theirs });
    const called = (id) => animals.get(unhide(id))?.n || '';
    $('tiles').innerHTML = round.map(({ id, v }, place) => `<li><img src="${fileOf({ id, v }, LOOKS)}" width="160" height="120" alt="" /><b style="--long: ${Math.max(...called(id).split(/[\s-]/).map((word) => word.length))}">${esc(called(id))}</b><strong class="${game.got[place] ? '' : 'none'}">+${ja ? t('{sum} points', { sum: game.got[place] }) : game.got[place]}</strong></li>`).join('');
    if (ja) {
        const got = game.got;
        import('./post-on-x.js').then(({ offerSmallPost }) => {
            if (got === game.got) offerSmallPost($('share'), 'zoom', got);
        });
    } else drawThree();
    picker.toTop();
    $('sum').focus({ preventScroll: true });
    gameLink($('best'), { game: 'zoom', code: game.code, got: game.got }, { got: game.got }, fresh);
    if (!fresh) return;
    measure('zoom_finish', { points: sum, ...language });
    if (sum >= FULL * .6) sfx.roar(); else sfx.win();
}
function start(code) {
    Object.assign(game, { code, look: 0, tries: [], got: [] });
    keep(game);
    round = roundOf(code, photos);
    history.replaceState(null, '', HOME);
    up();
    picker.toTop();
}
$('next').addEventListener('click', () => {
    sfx.go();
    if (game.got.length >= PHOTOS) { finish(true); return; }
    up();
    picker.toTop();
});
$('more').addEventListener('click', () => { sfx.go(); dare = null; start(newRound(photos, game.seen)); });

async function give(words, url, type) {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ text: words, url }); measure('share', { method: 'native', content_type: type, ...language }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try {
        await navigator.clipboard.writeText(`${words}\n${url}`);
        measure('share', { method: 'copy', content_type: type, ...language });
        $('said').textContent = ja ? t('Copied. Paste it to a friend.') : 'Copied. Paste it to anybody.';
    } catch { $('said').textContent = url; }
    setTimeout(() => { $('said').textContent = ''; }, 6000);
}
// The link leads to the photo's own page, so the friend sees it in the chat already: from way too close.
$('send').addEventListener('click', () => {
    const points = game.got.at(-1);
    give(t(points ? 'What animal is this? I got it on look {n}.' : 'What animal is this? I had no idea.', { n: WORTH.indexOf(points) + 1 }),
        location.origin + HOME + (ja ? '#photo-' : '/') + photo.id, 'zoom_photo');
});
$('share').addEventListener('click', () => {
    const sum = count(game.got);
    if (ja) {
        const words = [t('Way Too Close') + ' ' + t('{sum} of 500', { sum }), game.got.map(sign).join(''), t('You get the same photos. Can you beat it?')];
        give(words.join('\n'), `${location.origin}${HOME}#beat-${sum}-${game.code}`, 'zoom');
        return;
    }
    give(`Way Too Close: ${sum} of ${FULL}\n${game.got.map(sign).join('')}\nYou get the same photos. Can you beat it?`, `${location.origin}${HOME}/${round[0].id}#beat-${sum}-${game.code}`, 'zoom');
});

function open() {
    const [, points, code] = new RegExp(`^#beat-(\\d{1,3})-(${CODE})$`).exec(location.hash) || [];
    // One photo from a friend. Japanese links use a fragment instead of a separate page per photo.
    const sent = ja ? location.hash.startsWith('#photo-') && roundFrom(location.hash.slice(7), photos) :
        location.pathname.split('/')[2] && root.dataset.first;
    const mine = kept();
    dare = code && Number(points) <= FULL ? { code, points: Number(points) } : null;
    $('dare').hidden = !dare;
    if (dare) $('dare').textContent = t('A friend got {points} of {total} with these {n} photos. Beat that.', { points: dare.points, total: FULL, n: PHOTOS });
    const wanted = dare?.code || sent;
    if (wanted ? mine?.code !== wanted : !mine?.code) { start(wanted || root.dataset.first); return; }
    round = roundOf(game.code, photos);
    history.replaceState(null, '', HOME);
    if (game.got.length < PHOTOS) up();
    else if (dare || sent) finish(false);
    else start(newRound(photos, game.seen));
}

async function ready() {
    const [loaded, words, finder, small] = await Promise.all([
        loadAnimalIndex(), ja && import('../../../data/tongues/ja.json'),
        ja && import('../lib/tongue-finder.mjs'), ja && import('../../../data/tongues/small/ja.json')
    ]);
    if (!loaded.length) { root.dataset.phase = 'broken'; return; }
    if (ja) {
        const file = words.default;
        general = file.general;
        speak('ja', { ...file, lines: { ...file.lines, ...small.default } });
    }
    const list = ja ? named(loaded.filter(animal => !NEVER_OURS.includes(animal.s))) : loaded;
    animals = new Map(list.map((animal) => [animal.s, animal]));
    picker.load(list, ja ? finder.makeTongue(list, words.default, 'ja').lookUp : null);
    open();
}
ready().catch(() => { root.dataset.phase = 'broken'; });
