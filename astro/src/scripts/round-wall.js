import { DARE, FRIENDS, TRIAL_DAYS } from '../../../lib/allowance.mjs';
import { dayStart } from '../lib/extreme-diff-day.mjs';
import { watchRound } from './round-clock.js';
import { priceLabel } from './vip-price.js';
import { foreverPrice } from './forever-price.js';
import { named, say, tongue } from '../lib/tongue.mjs';
import { aimWords } from './held.js';
import { loadAnimalIndex } from './site.js';
import prices from '../styles/vip-price.css?inline';
import styles from '../styles/round-wall.css?inline';

// The animals a guest won are a better reason than a level. Null without one, and the door stays as it is.
async function wins(today) {
    try {
        const { comeAlong } = await import('./extreme-keeps.js');
        const wins = comeAlong(today);
        if (!wins.length) return null;
        const cards = new Map(named(await loadAnimalIndex()).map(a => [a.s, a]));
        const all = wins.filter(({ slug }) => cards.has(slug));
        const animal = all.length && cards.get(all[0].slug);
        return animal ? { n: all.length, rim: all[0].rim, animal } : null;
    } catch { return null; }
}

// The animal somebody came to take (take-it.js leaves it on the card) stays in sight. A slow answer doesn't hold up the doors.
async function aimOf({ wanted }, { back }) {
    const take = await Promise.race([wanted, new Promise(resolve => setTimeout(resolve, 1500))]);
    return take?.open && back === '/extreme-diff#take-' + take.slug ? take : null;
}

// Extreme Diff already speaks the player's language. One Ton only needs it here.
async function wallLanguage() {
    const { learn } = await import('./tongue.js');
    await learn(import.meta.glob('../../../data/tongues/daily/??.json'), import.meta.glob('../../../data/tongues/vip/??.json'));
}

export async function showDoors(here, card, bell, today, praise, ended, remind, joined, points) {
    const oneTon = here.back === '/one-ton#more';
    if (oneTon) await wallLanguage();
    const aim = card.wanted ? await aimOf(card, here) : null;
    if (here.closed) return;
    const $ = selector => card.querySelector(selector);
    const free = $('[data-free-round]');
    let mine = null;
    if (here.guest) {
        const asked = oneTon ? null : wins(today);
        const { openLimit } = await import('./join-form.js');
        mine = await asked;
        if (here.closed) return;
        card.lang = tongue();
        free.querySelector('.door-free').textContent = say('FREE');
        free.querySelector('.door-account').textContent = say('account');
        free.querySelector('.door-days').textContent = say('No limit for {n} days.', { n: TRIAL_DAYS });
        $('[data-limit-login]').textContent = say('Log in');
        if (mine) {
            const { n, animal } = mine;
            here.badge = n > 1 ? n : '';
            here.says = sum => n > 1 ? say('Your {n} animals, {bp} BattlePoints and {xp} XP come with you.', { ...sum, n })
                : say('Your {animal}, {bp} BattlePoints and {xp} XP come with you.', { ...sum, animal: animal.n });
        }
        if (aim) here.badge = '';
        points();
        const name = '{name}';
        await openLimit(card, here, say('Play now'), say('Creating account…'), joined, {
            button: free, name: say('You’ll be {name}.', { name }), password: say('No password needed.')
        });
        if (here.closed) return;
    }
    // Astro also includes the game chunk on pages with no wall. Attach these styles only here.
    const sheet = document.createElement('style');
    sheet.textContent = prices + styles;
    card.append(sheet);
    const end = dayStart(today + 1);
    const doors = $('[data-doors]');
    const wait = $('[data-wait]');
    const link = $('[data-continue]');
    const title = $('[data-limit-title]');
    const message = $('[data-limit-text]');
    const daily = here.force && card.parentElement.querySelector('a');
    $('[data-reset]').hidden = true;
    if (aim) title.replaceChildren(...aimWords(aim));
    else title.textContent = say(praise);
    message.textContent = here.guest ? say('That was your free extra round today.') : ended
        ? say('Your {days} days are over. That was your last free round today.', { days: TRIAL_DAYS })
        : say('That was your last free round today.');
    const now = $('[data-now-round]');
    const amount = $('[data-amount]');
    const clock = $('.flip');
    const tiles = clock.querySelectorAll('b');
    const units = [say('hours'), say('min'), say('sec')];
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    card.classList.add('wall');
    card.lang = tongue();
    link.hidden = true;
    doors.hidden = false;
    wait.querySelector('strong').textContent = say('Wait');
    wait.querySelector('p').textContent = say('for a free round');
    wait.append(bell);
    remind(true);
    clock.querySelectorAll('small').forEach((label, i) => { label.textContent = units[i]; });
    // The animal they came for stands in the level's place, or their closest win in the frame it has on the score screen.
    const tile = (aim || mine) && free.querySelector('.door-level');
    const medal = tile?.firstElementChild.src;
    if (tile) {
        tile.className = 'door-level won ' + (aim ? '' : mine.rim);
        tile.firstElementChild.src = (aim || mine).animal.i;
    }
    free.hidden = !here.guest;
    // A guest has one thing to do. Waiting is a line at the end, not a second door beside it.
    if (here.guest) {
        card.classList.add('free');
        $('[data-limit-guest]').after(wait);
    }
    now.hidden = Boolean(here.guest);
    if (!here.guest) {
        now.href = link.getAttribute('href');
        now.querySelector('p span').textContent = say('You pay once.');
        now.querySelector('p span:last-child').textContent = say('No limit, forever.');
        now.querySelector('.btn').textContent = say('Play now');
        foreverPrice().then(value => {
            const label = priceLabel(value || 'VIP');
            label.dataset.amount = '';
            amount.replaceWith(label);
        });
    }

    const time = new Date(end).toLocaleTimeString(tongue(), { hour: 'numeric', minute: '2-digit' });
    $('[data-spoken]').textContent = say('Free round at {time}.', { time });
    function paint(parts) {
        const digits = parts.join('');
        tiles.forEach((tile, i) => {
            if (tile.textContent === digits[i]) return;
            if (tile.textContent && !reduced.matches) tile.animate?.([
                { transform: 'perspective(120px) rotateX(-90deg)' },
                { transform: 'perspective(120px) rotateX(0)' }
            ], { duration: 300, easing: 'ease-out' });
            tile.textContent = digits[i];
        });
    }
    const stop = watchRound(clock, end, paint, () => {
        here.expired = true;
        here.stopDare?.();
        if (daily) daily.hidden = true;
        doors.hidden = message.hidden = wait.hidden = true;
        if (here.guest) {
            $('[data-limit-guest]').hidden = true;
            here.detach?.();
        }
        title.textContent = say('Your new round is here.');
        link.href = oneTon ? '/one-ton' : '/extreme-diff#play';
        // A hash-only change would keep yesterday's game in memory.
        link.onclick = event => {
            event.preventDefault();
            history.replaceState(null, '', link.href);
            location.reload();
        };
        link.textContent = say('Play');
        link.hidden = false;
    });
    if (DARE && !oneTon && !here.guest && here.challenge && here.friends < FRIENDS) {
        import('./dare.js').then(({ offerDare }) => offerDare(here, card, today)).catch(() => {});
    }
    here.close = () => {
        stop();
        here.stopDare?.();
        here.detach?.();
        sheet.remove();
        if (tile) {
            tile.className = 'door-level';
            tile.firstElementChild.src = medal;
        }
        if (daily) daily.hidden = false;
        $('[data-reset]').hidden = false;
        card.classList.remove('wall', 'free');
        doors.prepend(wait);
        wait.hidden = false;
        card.removeAttribute('lang');
        doors.hidden = true;
        link.hidden = message.hidden = false;
        link.onclick = null;
        card.append(bell);
    };
}
