// The card under a finished round (components/OnRoblox.astro): one of our five Roblox games. Everybody starts with another one and then
// sees all five in turn, so each is shown equally often. What's counted: that a card was seen, and the tap on it (lib/counted.mjs).
import { FIVE, forWhom, pictures, playUrl } from '../lib/five.mjs';
import { measure } from './analytics.js';
import { takeTurns } from './loops.js';

const KEY = 'abs-roblox-turn';
const card = document.querySelector('[data-on-roblox]');
let turn = Math.floor(Math.random() * FIVE.length);
try { const kept = localStorage.getItem(KEY); if (/^[0-4]$/.test(kept)) turn = Number(kept); } catch { /* nothing is kept here */ }
let seen = false;

function draw() {
    const game = FIVE[turn];
    const { small, big, wide, shows } = JSON.parse(card.dataset.pictures)[turn];
    const link = card.querySelector('a');
    const picture = card.querySelector('img');
    link.href = playUrl(game);
    link.dataset.robloxGame = game.id;
    card.querySelector('[data-on-roblox-says] span').textContent = game.dare;
    card.querySelector('[data-on-roblox-note]').textContent = `${game.name} is our own game. ${forWhom('it’s')}`;
    picture.srcset = `${small} 480w, ${big} ${wide}w`;
    picture.src = small;
    picture.alt = shows;
    const film = card.querySelector('.film');
    film.dataset.film = pictures(game).film;
    film.querySelector('video')?.remove();
}

if (card) {
    draw();
    card.hidden = false; // it stands inside the view of a finished round, which is hidden until then
    const { again } = takeTurns([card.querySelector('.film')]);
    new IntersectionObserver((looks) => {
        const { isIntersecting } = looks.at(-1);
        if (isIntersecting && !seen) {
            seen = true;
            measure('roblox_card', { game: FIVE[turn].id });
            try { localStorage.setItem(KEY, (turn + 1) % FIVE.length); } catch { /* nothing is kept here */ }
        } else if (seen && !card.getClientRects().length) {
            // Another round has begun: under that one stands the next game.
            seen = false;
            turn = (turn + 1) % FIVE.length;
            draw();
            again();
        }
    }, { threshold: .5 }).observe(card);
}
