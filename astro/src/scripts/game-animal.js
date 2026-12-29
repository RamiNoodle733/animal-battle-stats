import { dayAt } from '../lib/game-plan.mjs';
import { dayNumber, dayStart } from '../../../lib/game-day.mjs';

const profile = document.querySelector('[data-game-animal]');
const hook = profile.querySelector('[data-hook]');
const intro = profile.querySelector('[data-intro]');
const close = profile.querySelector('[data-close]');
const results = profile.querySelectorAll('[data-results]');
const daily = profile.querySelector('[data-day-start]');
const plan = daily && JSON.parse(daily.dataset.plan);
let timer, current;

function refresh() {
    clearTimeout(timer);
    const day = dayNumber(Date.now());
    const fights = dayAt(plan, day)?.fights;
    const today = Boolean(fights?.some(key => key.split('*').at(-1) === profile.dataset.slug));
    if (day !== current) {
        current = day;
        close.hidden = today;
        for (const box of results) box.open = !today;
        hook.textContent = today ? 'It’s in today’s 7 fights' : 'Fight it';
    }
    if (plan) timer = setTimeout(refresh, Math.min(60000, dayStart(day + 1) - Date.now() + 10));
    return today;
}

function retry() {
    intro.hidden = false;
    profile.querySelector('[data-game-fight]').hidden = true;
    hook.textContent = 'Couldn’t load the fights. Tap to retry.';
}

async function play(rival) {
    const today = refresh();
    if (hook.disabled) return;
    hook.disabled = true;
    try {
        const { openAnimal } = await import('./game-fight.js');
        intro.hidden = true;
        openAnimal(today ? '' : rival, today);
    } catch (error) {
        retry();
        console.error(error);
    } finally { hook.disabled = false; }
}

hook.addEventListener('click', () => play(''));
profile.querySelector('[data-back-card]').addEventListener('click', () => {
    profile.querySelector('[data-game-fight]').hidden = true;
    intro.hidden = false;
    hook.focus({ preventScroll: true });
    intro.scrollIntoView({ block: 'center' });
});
close.addEventListener('click', event => {
    const row = event.target.closest('[data-rival]');
    if (row) play(row.dataset.rival);
});
profile.addEventListener('day-error', retry);
window.addEventListener('pageshow', refresh);
document.addEventListener('visibilitychange', refresh);
refresh();
