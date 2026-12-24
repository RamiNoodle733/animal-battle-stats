// What a finished animal bracket pays (components/AnimalBracket.astro). The first one of a day pays, and each bracket only once. A signed-in
// player's answers go to the server, which plays the fights itself (lib/bracket.js, lib/rewards.js). A guest sees what is waiting, worked
// out with the same rules, and keeps it by making an account.
import { payFor } from '../lib/bracket.mjs';
import { untilNext } from '../lib/extreme-diff-day.mjs';
import { insideApp } from '../lib/in-app.mjs';
import { still } from './extreme-diff-show.js';
import { authApi, escapeHtml as esc, showReward, visitor } from './site.js';
import { sfx } from './sfx.js';

const count = (number) => number.toLocaleString('en-US');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, still ? 0 : ms));

// pending(): finished brackets that aren't on an account yet, as { id, picks, points }. here(): the finished one on screen as
// { id, saved, points }, or null. markSaved(ids): these are on an account now. `loaded`: the animals are there, without them nobody can
// say what a bracket is worth.
export function makeBracketPay({ root, loaded, pending, here, markSaved }) {
    const panel = root.querySelector('[data-pay]');
    const $ = (selector) => panel.querySelector(selector);
    let player; // undefined until it is known, then the signed-in player, or null for a guest
    let offers = null; // which sign-ins are set up
    let open = false;
    let sending = null;

    function part(...names) {
        panel.hidden = false;
        for (const node of panel.querySelectorAll('[data-pay-part]')) node.hidden = !names.includes(node.dataset.payPart);
    }
    function note(html) {
        part('say');
        $('[data-pay-part="say"]').innerHTML = html;
    }
    function level({ level: at, xp, xpToNext }) {
        const top = !Number.isFinite(xpToNext);
        $('[data-pay-level]').textContent = `Level ${at}`;
        $('[data-pay-bar]').style.setProperty('--full', top ? 1 : Math.min(1, xp / xpToNext).toFixed(3));
        $('[data-pay-left]').textContent = top ? 'Top level' : `${count(xp)} / ${count(xpToNext)} XP`;
    }
    // Each number drops in, and the total counts up with it. A level gained on the way pays a little too, and has a line of its own.
    async function numbers({ lines, points }, { coins, xp, levelCoins, newLevel }, first) {
        const rows = lines.map(({ key, coins: paid }) => [paid, key === 'finish' ? 'Finishing it' : `${points} points`]);
        if (levelCoins) rows.push([levelCoins, `Level ${newLevel}`]);
        const list = $('[data-pay-lines]');
        list.innerHTML = rows.map(([paid, label]) => `<li><b>${count(paid)}</b>${esc(label)}</li>`).join('');
        $('[data-pay-xp]').textContent = `${count(xp)} XP`;
        const total = $('[data-pay-coins]');
        total.textContent = count(coins);
        if (!first || still) return;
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

    const later = () => note(`Only the first bracket of a day pays. The next one pays in ${untilNext(Date.now())}.`);
    async function settle(first) {
        if (sending) await sending;
        const account = player.economy.bracket;
        if (!account) return hide();
        const known = pending().filter(({ id }) => account.done.includes(id)).map(({ id }) => id);
        if (known.length) markSaved(known);
        const games = pending();
        if (!games.length) return open ? note('It’s on your account.') : hide();
        const before = { level: window.ABS_USER.level, xp: window.ABS_USER.xp, xpToNext: window.ABS_USER.xpToNext };
        if (open) note('Saving it to your account…');
        sending = authApi('bracket', { method: 'POST', body: { brackets: games.map(({ id, picks }) => ({ id, picks })) } });
        const result = await sending;
        sending = null;
        const reward = result.ok ? result.body.data : null;
        if (!reward) {
            if (!open) return;
            return note(result.status === 401 ? `You’ve been logged out. <a class="link" href="${logIn()}">Log in</a> and it gets saved.`
                : 'It couldn’t be saved to your account. <button class="xd-link" type="button" data-pay-retry>Try again</button>');
        }
        markSaved(games.map(({ id }) => id));
        player.economy = reward.economy;
        if (reward.bracket) showReward(reward, open ? $('[data-pay-coins]') : null, { quiet: open });
        if (!open) return;
        if (!reward.bracket) return later();
        part('sum', 'levels');
        level(before);
        await numbers(reward.bracket, reward, first);
        level(reward.progression);
        if (reward.levelsGained?.length) sfx.win();
    }

    /* ---------------------------------------------------------------- a guest */

    const back = () => encodeURIComponent(location.pathname);
    const logIn = () => `/login?returnTo=${back()}`;
    // Of everything on this device the best one gets paid, because a day pays once.
    async function invite(first) {
        const best = pending().sort((a, b) => b.points - a.points)[0];
        if (!best) return here()?.saved ? note(`This one is on an account. <a class="link" href="${logIn()}">Log in</a>`) : hide();
        const paid = payFor(best.points);
        part('sum', 'join');
        $('[data-join-email]').href = `/signup?returnTo=${back()}`;
        $('[data-join-login]').href = logIn();
        const inside = insideApp(navigator.userAgent, navigator.standalone);
        for (const link of panel.querySelectorAll('[data-join-with]')) {
            link.href = `/api/auth?action=${link.dataset.joinWith}-start&returnTo=${back()}`;
            offers.then((offered) => { link.hidden = !offered[link.dataset.joinWith] || (inside && link.dataset.joinWith === 'google'); });
        }
        await numbers({ lines: paid.lines, points: best.points }, paid, first);
    }

    function hide() { panel.hidden = true; }
    function draw(first = false) {
        if (player === undefined) return;
        if (player) settle(first);
        else if (!open) hide();
        else if (window.ABS_UNSURE) note('It’s safe on this device, but the server isn’t answering. Refresh the page to see your BattlePoints.');
        else invite(first);
    }
    panel.addEventListener('click', (event) => { if (event.target.closest('[data-pay-retry]')) draw(); });
    Promise.all([visitor, loaded]).then(([user]) => {
        player = user?.economy ? user : null;
        if (!player) offers = authApi('providers').then((result) => result.body?.data || {});
        // Somebody who just made an account comes back to a new bracket: the finished one is saved all the same.
        draw();
    });

    return {
        show(first) { open = true; hide(); draw(first); },
        hide() { open = false; hide(); }
    };
}
