import { dayNumber } from '../../../lib/game-day.mjs';
import { measure } from './analytics.js';
import { authApi, toast } from './site.js';

// Both windows and the result share one answer, including a failed lookup. A new payment never needs a GET.
let saved;
const lang = document.documentElement?.lang || 'ja';
function gameToday() {
    const game = window.ABS_USER?.economy?.rare?.game;
    return game?.tongue === lang && game.day === dayNumber() ? game : null;
}

export function todayBoard() {
    const game = gameToday();
    if (!game) return null;
    const user = window.ABS_USER;
    if (saved?.user !== user || saved.day !== game.day) {
        const answer = authApi(`rare-board&day=${game.day}&tongue=${lang}`).then(({ ok, body }) => ok && body.data?.day === game.day ? body.data : null);
        saved = { user, day: game.day, answer };
    }
    return saved.answer;
}

export function watchRanking() {
    const plate = document.querySelector('[data-rare] [data-rank]');
    const root = plate?.closest('[data-rare]');
    async function draw() {
        if (!plate) return;
        const day = Number(root.dataset.rankDay);
        // A guest gets the way onto it. Nothing is asked: the place comes with the account.
        const guest = window.ABS_AUTH === 'guest' && !window.ABS_UNSURE;
        plate.hidden = !(window.ABS_USER || guest) || day !== dayNumber();
        plate.disabled = !guest;
        plate.querySelector('span').textContent = guest ? plate.dataset.guest : plate.dataset.title;
        for (const part of ['strong', 'small']) plate.querySelector(part).textContent = '';
        if (plate.hidden || guest || !gameToday()) return;
        const board = await todayBoard();
        if (day !== Number(root.dataset.rankDay)) return;
        if (!board) { plate.hidden = true; return; }
        const few = board.of < 5;
        plate.querySelector('strong').textContent = (few ? plate.dataset.few : plate.dataset.placeLabel).replace('*', board.place);
        plate.querySelector('small').textContent = few ? '' : plate.dataset.of.replace('*', board.of);
        plate.disabled = false;
    }
    document.addEventListener('abs:reward', ({ detail }) => {
        const game = gameToday();
        if (!game || !(detail.board || detail.days?.some(row => row.name === 'rare' && row.day === game.day))) return;
        saved = { user: window.ABS_USER, day: game.day, answer: Promise.resolve(detail.board?.day === game.day ? detail.board : null) };
        draw();
    });
    if (!plate) return;
    new MutationObserver(draw).observe(root, { attributes: true, attributeFilter: ['data-rank-day'] });
    document.addEventListener('abs:user', draw);
    document.addEventListener('abs:guest', draw);
    plate.addEventListener('click', () => {
        if (window.ABS_USER) return import('./ja-records.js').then(({ ranking }) => ranking()).catch(() => toast(root.dataset.failed));
        measure(lang + '_rank_join');
        document.querySelector('[data-player-chip]').click(); // the sign-up over the game (JapaneseHeader.astro)
    });
    draw();
}
