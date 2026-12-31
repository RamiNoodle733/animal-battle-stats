import { burst } from './load-effects.js';
import { showLevel } from './levels.js';
// What a finished animal bracket pays (components/AnimalBracket.astro), and a finished list of animals somebody could beat
// (components/BeatAnimals.astro): the same for everybody, right or wrong. The first one of a day pays, and each only once. A signed-in
// player's go to the server (lib/rewards.js). A guest sees what is waiting, and keeps it by making an account.
import { makeWeek } from './week-place.js';
import { PAY as BRACKET_PAY } from '../lib/bracket.mjs';
import { untilNext } from '../lib/extreme-diff-day.mjs';
import { still } from './extreme-diff-show.js';
import { offerJoin, signIns } from './join.js';
import { waitingLine } from './waiting-line.js';
import { authApi, escapeHtml as esc, showReward, scoreVisitor } from './site.js';
import { sfx } from './sfx.js';

const count = (number) => number.toLocaleString('en-US');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, still ? 0 : ms));

// What the server calls the game and its list of finished ones, and what a line here calls one of them.
const BRACKET = { action: 'bracket', sent: 'brackets', one: 'bracket', pay: BRACKET_PAY };

// pending(): finished brackets that aren't on an account yet, as { id, picks }. here(): the finished one on screen as { id, saved }, or
// null. markSaved(ids): these are on an account now.
export function makeBracketPay({ root, pending, here, markSaved, game: { action, sent, one, pay: PAY } = BRACKET }) {
    const panel = root.querySelector('[data-pay]');
    const $ = (selector) => root.querySelector(selector);
    const join = panel.querySelector('[data-pay-part="join"]');
    const week = makeWeek(root, (user) => { player = user; draw(); }, join, tidy);
    let player; // undefined until it is known, then the signed-in player, or null for a guest
    let open = false;
    let sending = null;

    // A guest's ways to an account stand under the place in the week.
    function part(...names) {
        root.querySelector('[data-ground-win]')?.remove();
        for (const node of root.querySelectorAll('[data-pay-part]')) node.hidden = !names.includes(node.dataset.payPart);
        tidy();
    }
    // The panel shows as long as one of the parts standing in it does.
    function tidy() {
        panel.hidden = !panel.querySelector('[data-pay-part]:not([hidden])');
    }
    function note(html) {
        part('say');
        $('[data-pay-part="say"]').innerHTML = html;
    }
    function level({ level: at, xp, xpToNext, prestige }, reward) {
        showLevel(root, { level: at, xp, prestige }, reward);
        const top = !Number.isFinite(xpToNext);
        if (!prestige) $('[data-pay-level]').textContent = `Level ${at}`;
        $('[data-pay-bar]').style.setProperty('--full', top ? 1 : Math.min(1, xp / xpToNext).toFixed(3));
        $('[data-pay-left]').textContent = top ? 'Top level' : `${count(xp)} / ${count(xpToNext)} XP`;
    }
    // The number drops in and counts up. A level gained on the way pays a little too, so then each has a line of its own.
    async function numbers({ coins, xp, levelCoins, newLevel }, first) {
        const rows = levelCoins ? [[coins - levelCoins, `Finishing the ${one}`], [levelCoins, `Level ${newLevel}`]] : [];
        const list = $('[data-pay-lines]');
        list.innerHTML = rows.map(([paid, label]) => `<li><b>${count(paid)}</b>${esc(label)}</li>`).join('');
        $('[data-pay-xp]').textContent = `${count(xp)} XP`;
        const total = $('[data-pay-coins]');
        total.textContent = count(coins);
        if (!first || still || document.hidden) return;
        if (action === 'bracket' && coins) burst(root.querySelector('[data-line]'), total);
        if (!rows.length) {
            total.textContent = '0';
            await pause(250);
            sfx.coin();
            total.textContent = count(coins);
            return total.animate([{ transform: 'translateY(-22px) scale(1.7)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'ease-in' });
        }
        const items = [...list.children];
        for (const item of items) item.classList.add('wait');
        total.textContent = '0';
        let so = 0;
        for (const [index, item] of items.entries()) {
            await pause(index ? 380 : 250);
            item.classList.remove('wait');
            item.animate([{ transform: 'translateY(-22px) scale(1.7)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 190, easing: 'ease-in' });
            so += rows[index][0];
            await pause(170);
            sfx.coin();
            total.textContent = count(index === items.length - 1 ? coins : so);
            total.animate([{ transform: 'scale(1.28)' }, { transform: 'none' }], { duration: 240, easing: 'ease-out' });
        }
    }

    /* ---------------------------------------------------------------- a signed-in player */

    const later = () => note(`Only your first ${one} each day earns BattlePoints. The next one does in ${untilNext(Date.now())}.`);
    async function settle(first) {
        if (sending) await sending;
        const account = player.economy[action];
        if (!account) return hide();
        const known = pending().filter(({ id }) => account.done.includes(id)).map(({ id }) => id);
        if (known.length) markSaved(known);
        const games = pending();
        if (!games.length && open) week.show(player);
        if (!games.length) return open ? note('It’s saved to your account.') : hide();
        const before = { prestige: window.ABS_USER.prestige, level: window.ABS_USER.level, xp: window.ABS_USER.xp, xpToNext: window.ABS_USER.xpToNext };
        if (open) note('Saving it to your account…');
        sending = authApi(action, { method: 'POST', body: { [sent]: games.map(({ id, picks }) => ({ id, picks })) } });
        const result = await sending;
        sending = null;
        const reward = result.ok ? result.body.data : null;
        if (!reward) {
            if (!open) return;
            week.hide();
            return note(result.status === 401 ? `You’ve been logged out. <a class="link" href="${logIn()}">Log in</a> and it gets saved.`
                : 'It couldn’t be saved to your account. <button class="xd-link" type="button" data-pay-retry>Try again</button>');
        }
        markSaved(games.map(({ id }) => id));
        player.economy = reward.economy;
        if (reward[action]) showReward(reward, open ? $('[data-pay-coins]') : null, { quiet: open, fly: !open || action !== 'bracket' });
        if (!open) return;
        week.show(player);
        if (!reward[action]) return later();
        part('sum', 'levels');
        level(before);
        await numbers(reward, first);
        level(reward.progression, reward);
        if (reward.levelsGained?.length) sfx.win();
    }

    /* ---------------------------------------------------------------- a guest */

    const back = () => encodeURIComponent(location.pathname);
    const logIn = () => `/login?returnTo=${back()}`;
    async function invite(first) {
        if (!pending().length) return here()?.saved ? note(`This one is on an account. <a class="link" href="${logIn()}">Log in</a>`) : hide();
        week.show(null, PAY);
        part('sum', 'join');
        week.waits(waitingLine(PAY.coins, PAY.xp));
        offerJoin(join, back());
        await numbers(PAY, first);
    }

    function hide() { part(); }
    function draw(first = false) {
        if (player === undefined) return;
        if (player) settle(first);
        else if (!open) hide();
        else if (window.ABS_UNSURE) note('It’s safe on this device, but the server isn’t answering. Refresh the page to see your BattlePoints.');
        else invite(first);
    }
    panel.addEventListener('click', (event) => { if (event.target.closest('[data-pay-retry]')) { week.wait(); draw(); } });
    scoreVisitor.then((user) => {
        player = user?.economy ? user : null;
        if (!player) signIns();
        // Somebody who just made an account comes back to a new bracket: the finished one is saved all the same.
        draw();
    });
    document.addEventListener('abs:save-scores', () => {
        if (!open && !sending && player && pending().length) settle(false);
    });

    return {
        show(first) { week.wait(); open = true; hide(); draw(first); },
        hide() { week.hide(); open = false; hide(); }
    };
}
