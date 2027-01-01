// The ways into Extreme Diff from other pages (components/DailyGame.astro). The page opens on today's first
// opponent by itself. This adds what is yours: how far you are, your score, your streak, the BattlePoints
// waiting for a guest, or the rival to beat. And a word from whoever is in the arena.
import { ROUNDS, dayNumber, untilNext, savedGame, finished, onThisDevice } from '../lib/extreme-diff-day.mjs';
import { visitor } from './site.js';
import { readGuess } from '../lib/next-guess.mjs';
import { LOOK } from '../lib/next-pay.mjs';

const TAUNTS = ['send whoever', 'who wants it', 'bring a friend', 'be so serious rn', 'you sure about this', 'anybody?? hello??', 'still undefeated btw', 'i woke up like this'];
const taunt = TAUNTS[Math.floor(Math.random() * TAUNTS.length)];
const count = (value) => value.toLocaleString('en-US');

const links = [...document.querySelectorAll('[data-daily-game]')].map((node) => {
    const ask = node.querySelector('[data-dg-ask]');
    return { node, ask, question: [...ask.childNodes], note: node.querySelector('[data-dg-note]').textContent, go: node.querySelector('[data-dg-go]').textContent };
});
const today = dayNumber(Date.now());
const here = savedGame(today);
const fought = finished(here) ? 0 : here?.picks.length || 0; // of a game still going

/* ---- what the card says. Everything it knows is in here. */

let { streak, saving, played: counted, coins } = onThisDevice(today);
let score = finished(here) ? here.score : null; // today's, once it is played
let rivals = []; // the ones who played today, best first
// Whoever is done here goes on to the day's seven questions (/rare-spawn) and then to its hidden animal (/mystery-fighter), unless they
// have been there today.
let named = false;
try { named = JSON.parse(localStorage.getItem(`abs-rare-${today}`)).typed.length > 0; } catch { /* not yet, or storage is blocked */ }
let guessed = false;
try { guessed = JSON.parse(localStorage.getItem(`abs-mystery-${today}`)).tries.length > 0; } catch { /* not yet, or storage is blocked */ }

// They locked in a guess about today's hidden animal (scripts/next-opponent.js) and haven't seen it yet. Then nothing here
// gives it away: the card shows the same close-up again.
let waiting = false;
let locked = false;
function checkGuess(account) {
    const kept = readGuess(today);
    locked = Boolean(kept?.guess || account?.day === today);
    waiting = !kept?.opened && locked;
}
checkGuess();
window.addEventListener('pageshow', ({ persisted }) => {
    if (!persisted) return;
    checkGuess(window.ABS_USER?.economy?.nextGuess);
    draw();
});
function lines({ note, go }) {
    if (waiting) return { ask: 'Were you right?', note: 'The hidden animal is out', go: 'Look' };
    if (score !== null) {
        const mine = { ask: `You got ${score} today`, note: `New fights in ${untilNext(Date.now())}`, go: 'See score', say: 'same time tomorrow?' };
        const ahead = rivals.filter((rival) => rival.today.score > score).at(-1);
        const [first] = rivals;
        if (coins) return { ...mine, note: `${count(coins)} BattlePoints are waiting for you`, go: 'Claim them' };
        if (!named) return { ...mine, note: 'Now name an animal nobody else thinks of', go: 'Play', say: 'dont say lion', to: '/rare-spawn' };
        if (!guessed) return { ...mine, note: 'Now guess today’s hidden animal', go: 'Guess', say: 'someones hiding btw', to: '/mystery-fighter' };
        if (ahead) return { ...mine, note: `${ahead.displayName} is ahead with ${ahead.today.score}` };
        if (first) return { ...mine, note: first.today.score === score ? `Tied with ${first.displayName}` : `You’re ahead of ${rivals.length > 1 ? `${rivals.length} rivals` : first.displayName}` };
        return mine;
    }
    if (fought) return { note: `Fight ${fought + 1} of ${ROUNDS} is waiting`, go: 'Keep going', say: 'you left me on read' };
    const [best] = rivals;
    if (best) return { note: `${best.displayName} got ${best.today.score} today`, go: best.today.score < ROUNDS * 100 ? `Beat ${best.today.score}` : go, say: taunt };
    if (counted && streak) return { note: `${streak} ${streak === 1 ? 'day' : 'days'} in a row`, go, say: taunt };
    if (streak) return { note: saving ? `Play today to save your ${streak}-day streak` : `Make it ${streak + 1} days in a row`, go, say: taunt };
    return { note, go, say: taunt };
}
function draw() {
    for (const link of links) {
        const { ask, to = '/extreme-diff', ...texts } = lines(link);
        if (link.node.classList.contains('dg-stage')) {
            link.node.classList.toggle('dg-resume', locked || score !== null || fought > 0 || Boolean(here?.startedAt));
        }
        link.node.setAttribute('href', to);
        link.ask.replaceChildren(...(ask ? [ask] : link.question));
        for (const [name, text] of Object.entries(texts)) {
            const node = link.node.querySelector(`[data-dg-${name}]`);
            if (node) node.textContent = text;
        }
        link.node.querySelector('[data-dg-say]')?.toggleAttribute('hidden', waiting);
        const back = link.node.querySelector('.dg-back');
        if (waiting !== link.node.classList.contains('dg-out')) {
            if (waiting) link.arena = back.src;
            back.src = waiting ? `/api/next/${today}/${LOOK}.webp?clock=${new Date().getTimezoneOffset()}` : link.arena;
        }
        link.node.classList.toggle('dg-out', waiting);
        link.node.classList.remove('dg-wait');
    }
}
draw();

// The account knows the streak, and games finished on another device.
visitor.then(async (user) => {
    if (user?.economy?.nextGuess) {
        checkGuess(user.economy.nextGuess);
        draw();
    }
    const account = user?.economy?.extreme;
    if (!account) return;
    ({ streak, saving, counted } = account);
    coins = 0;
    named ||= Boolean(user.economy.rare?.game);
    guessed ||= Boolean(user.economy.mystery?.game);
    // A game somebody else on this device has saved is not this player's.
    score = account.game ? account.game.score : here?.saved ? null : score;
    draw();
    const { askRivals } = await import('./rivals.js');
    rivals = (await askRivals())?.rivals.filter((rival) => rival.today) || [];
    if (rivals.length) draw();
}).catch(() => {});

/* ---- who is in the arena */

// Someone else is up when your game is half played, or when the page is too old to know today's opponent.
const halfway = fought > 0;
const wrong = halfway ? links : links.filter(({ node }) => Number(node.dataset.day) !== today);
if (wrong.length) {
    Promise.all([import('../lib/extreme-diff.mjs'), import('../../../data/extreme-diff-fighters.json'), import('../../../data/art-facing.json'), import('./site.js').then(({ loadAnimalIndex }) => loadAnimalIndex())])
        .then(([{ deal }, { default: pools }, { default: facing }, animals]) => {
            const { slug, arena } = deal(today, pools)[halfway ? fought : 0];
            const animal = animals.find((item) => item.s === slug);
            if (!animal) return;
            for (const { node, question } of wrong) {
                const img = node.querySelector('[data-dg-art] img');
                node.dataset.day = today;
                node.dataset.slug = slug;
                img.removeAttribute('srcset');
                img.src = animal.m;
                img.style.cssText = `--ar:${animal.ar || 1};--k:${animal.k || 1}`;
                img.classList.toggle('turned', !facing.left.includes(slug));
                question.find((part) => part.matches?.('[data-dg-name]')).textContent = `${/^(?!eu)[aeiou]/i.test(animal.n) ? 'an' : 'a'} ${animal.n}`;
                const back = node.querySelector('.dg-back');
                if (arena === 'water' && !waiting) back.src = back.dataset.water;
            }
        }).catch(() => {});
}
