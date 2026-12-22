// The ways into Extreme Diff from other pages (components/DailyGame.astro). The page opens on today's first
// opponent by itself. This adds your own game once you've started it, and a word from whoever is waiting.
import { ROUNDS, dayNumber, untilNext, savedGame, finished } from '../lib/extreme-diff-day.mjs';

const TAUNTS = ['send whoever', 'who wants it', 'bring a friend', 'be so serious rn', 'you sure about this', 'anybody?? hello??', 'still undefeated btw', 'i woke up like this'];

const links = [...document.querySelectorAll('[data-daily-game]')];
const today = dayNumber(Date.now());
const game = savedGame(today);
const fought = game?.picks?.length || 0;
const done = finished(game);

function show(link, texts) {
    for (const [name, text] of Object.entries(texts)) {
        const node = link.querySelector(`[data-dg-${name}]`);
        if (node) node.textContent = text;
    }
}
for (const link of links) {
    show(link, { say: done ? 'same time tomorrow?' : fought ? 'you left me on read' : TAUNTS[Math.floor(Math.random() * TAUNTS.length)] });
    link.querySelector('[data-dg-say]')?.removeAttribute('hidden');
    if (done) show(link, { ask: Number.isFinite(game.score) ? `You got ${game.score} today` : 'You played today', note: `New fights in ${untilNext(Date.now())}`, go: 'See your score' });
    else if (fought) show(link, { note: `Fight ${fought + 1} of ${ROUNDS} is waiting`, go: 'Keep going' });
}

// Someone else is up when your game is half played, or when the page is too old to know today's opponent.
const wrong = fought && !done ? links : links.filter((link) => Number(link.dataset.day) !== today);
if (wrong.length) {
    Promise.all([import('../lib/extreme-diff.mjs'), import('../../../data/extreme-diff-fighters.json'), import('../../../data/art-facing.json'), import('./site.js').then(({ loadAnimalIndex }) => loadAnimalIndex())])
        .then(([{ deal }, { default: pools }, { default: facing }, animals]) => {
            const { slug, arena } = deal(today, pools)[done ? 0 : fought];
            const animal = animals.find((item) => item.s === slug);
            if (!animal) return;
            for (const link of wrong) {
                const img = link.querySelector('[data-dg-art] img');
                link.dataset.day = today;
                link.dataset.slug = slug;
                img.removeAttribute('srcset');
                img.src = animal.m;
                img.style.cssText = `--ar:${animal.ar || 1};--k:${animal.k || 1}`;
                img.classList.toggle('turned', !facing.left.includes(slug));
                show(link, { name: `${/^[aeiou]/i.test(animal.n) ? 'an' : 'a'} ${animal.n}` });
                const back = link.querySelector('.dg-back');
                if (arena === 'water') back.src = back.dataset.water;
            }
        }).catch(() => {});
}
