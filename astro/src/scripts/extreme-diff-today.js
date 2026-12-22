// The ways into Extreme Diff from other pages (components/DailyGame.astro): each shows today's first
// opponent, whatever day the page was built, and your own score once you've played.
import pools from '../../../data/extreme-diff-fighters.json';
import { ROUNDS, dayNumber, untilNext, savedGame, finished } from '../lib/extreme-diff-day.mjs';
import { deal } from '../lib/extreme-diff.mjs';
import { loadAnimalIndex, artVars } from './site.js';

const links = [...document.querySelectorAll('[data-daily-game]')];
const today = dayNumber(Date.now());
const { slug } = deal(today, pools)[0];
const stale = links.filter((link) => link.dataset.slug !== slug);
if (stale.length) {
    loadAnimalIndex().then((list) => {
        const animal = list.find((item) => item.s === slug);
        if (!animal) return;
        for (const link of stale) {
            link.dataset.slug = slug;
            const img = link.querySelector('[data-dg-art] img');
            img.removeAttribute('srcset');
            img.src = animal.m;
            img.style.cssText = artVars(animal);
            const name = link.querySelector('[data-dg-name]');
            if (name) name.textContent = `${/^[aeiou]/i.test(animal.n) ? 'an' : 'a'} ${animal.n}`;
        }
    }).catch(() => {});
}

const game = savedGame(today);
if (game?.picks?.length) {
    const done = finished(game);
    const score = Number.isFinite(game.score) ? `You got ${game.score} today` : 'Played today';
    for (const link of links) {
        link.querySelector('[data-dg-note]').textContent = done
            ? `${score}. New fights in ${untilNext(Date.now())}`
            : `Fight ${game.picks.length + 1} of ${ROUNDS} is waiting`;
        const go = link.querySelector('[data-dg-go]');
        if (go) go.textContent = done ? 'See your score' : 'Keep going';
    }
}
