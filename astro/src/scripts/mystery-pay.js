// What a finished day of Mystery Fighter pays (components/MysteryFighter.astro). A signed-in player's game goes to the server, which
// looks up who was hiding and pays once for each day (lib/mystery.js, lib/rewards.js). A guest sees what is waiting, worked out with the
// same rules, and keeps it by making an account.
import { PAID_DAYS } from '../../../lib/extreme-pay.mjs';
import { addDays, newSave } from '../lib/mystery.mjs';
import { insideApp } from '../lib/in-app.mjs';
import { still } from './extreme-diff-show.js';
import { authApi, escapeHtml as esc, showReward, visitor } from './site.js';
import { sfx } from './sfx.js';

const count = (number) => number.toLocaleString('en-US');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, still ? 0 : ms));

// today(): the day on screen. finishedOn(day): a finished game on this device as { day, tries, found, saved }, or null.
// markSaved(days): these are on an account now. take(game): the account has another game for today, so that one shows.
export function makeMysteryPay({ root, today, finishedOn, markSaved, take }) {
    const panel = root.querySelector('[data-pay]');
    const $ = (selector) => panel.querySelector(selector);
    let player; // undefined until it is known, then the signed-in player, or null for a guest
    let offers = null; // which sign-ins are set up
    let open = false;
    let sending = null;

    const LABEL = { finish: 'Playing today', found: 'Finding it' };
    const labelOf = ({ key }, streak) => LABEL[key] || `${streak} days in a row`;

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
    // Several days at once are added up. Each number drops in, and the total counts up with it.
    // A level gained on the way pays a little too, and has a line of its own.
    async function numbers(days, { coins, xp, levelCoins, newLevel }, fresh) {
        const sum = {};
        for (const { lines } of days) for (const line of lines) sum[line.key] = (sum[line.key] || 0) + line.coins;
        const rows = Object.entries(sum).map(([key, paid]) => [paid, labelOf({ key }, days.at(-1).streak)]);
        if (levelCoins) rows.push([levelCoins, `Level ${newLevel}`]);
        const list = $('[data-pay-lines]');
        list.innerHTML = rows.map(([paid, label]) => `<li><b>${count(paid)}</b>${esc(label)}</li>`).join('');
        $('[data-pay-xp]').textContent = `${count(xp)} XP`;
        const total = $('[data-pay-coins]');
        total.textContent = count(coins);
        if (!fresh || still) return;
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

    // Everything on this device that this account can still be paid for: a week for its first game, then today and yesterday.
    function waiting(last) {
        const games = [];
        for (let day = today() - (last === null ? PAID_DAYS - 1 : 1); day <= today(); day += 1) {
            const game = finishedOn(day);
            if (game && !game.saved && (last === null || day > last)) games.push(game);
        }
        return games;
    }
    async function settle(fresh) {
        if (sending) await sending;
        const account = player.economy.mystery;
        if (!account) return hide();
        // The account's own game of this day. A page left open over midnight still has yesterday's here.
        const theirs = account.game?.day === today() ? account.game : null;
        if (theirs && theirs.tries.join() !== finishedOn(today())?.tries.join()) return take(theirs);
        const games = waiting(account.last);
        if (!games.length) return theirs ? paid([theirs], theirs, window.ABS_USER, false) : hide();
        const before = { level: window.ABS_USER.level, xp: window.ABS_USER.xp, xpToNext: window.ABS_USER.xpToNext };
        note('Saving it to your account…');
        sending = authApi('mystery', { method: 'POST', body: { games: games.map(({ day, tries }) => ({ day, tries })) } });
        const result = await sending;
        sending = null;
        const reward = result.ok ? result.body.data : null;
        if (!reward) {
            if (!open) return;
            return note(result.status === 401 ? `You’ve been logged out. <a class="link" href="${logIn()}">Log in</a> and it gets saved.`
                : 'It couldn’t be saved to your account. <button class="xd-link" type="button" data-pay-retry>Try again</button>');
        }
        markSaved(games.map(({ day }) => day));
        player.economy = reward.economy;
        showReward(reward, $('[data-pay-coins]'), { quiet: true });
        if (!open) return;
        if (!reward.days?.length) return reward.economy.mystery.game ? settle(false) : hide();
        await paid(reward.days, reward, before, fresh);
        level(reward.progression);
        if (reward.levelsGained?.length) sfx.win();
    }
    async function paid(days, sums, now, fresh) {
        part('sum', 'levels');
        level(now);
        await numbers(days, sums, fresh);
    }

    /* ---------------------------------------------------------------- a guest */

    const back = () => encodeURIComponent(location.pathname);
    const logIn = () => `/login?returnTo=${back()}`;
    async function invite(fresh) {
        const games = waiting(null);
        const save = newSave();
        const days = addDays(save, games);
        if (!days.length) return finishedOn(today())?.saved ? note(`This one is on an account. <a class="link" href="${logIn()}">Log in</a>`) : hide();
        const total = (key) => days.reduce((sum, day) => sum + day[key], 0);
        part('sum', 'join');
        $('[data-pay-why]').textContent = save.streak > 1 ? `Make a free account to keep it, and your ${save.streak}-day streak.` : 'Make a free account to keep it.';
        $('[data-join-email]').href = `/signup?returnTo=${back()}`;
        $('[data-join-login]').href = logIn();
        const inside = insideApp(navigator.userAgent, navigator.standalone);
        for (const link of panel.querySelectorAll('[data-join-with]')) {
            link.href = `/api/auth?action=${link.dataset.joinWith}-start&returnTo=${back()}`;
            offers.then((offered) => { link.hidden = !offered[link.dataset.joinWith] || (inside && link.dataset.joinWith === 'google'); });
        }
        await numbers(days, { coins: total('coins'), xp: total('xp') }, fresh);
    }

    function hide() { panel.hidden = true; }
    function draw(fresh = false) {
        if (!open || player === undefined) return;
        if (player) settle(fresh);
        else if (window.ABS_UNSURE) note('It’s safe on this device, but the server isn’t answering. Refresh the page to see your BattlePoints.');
        else invite(fresh);
    }
    panel.addEventListener('click', (event) => { if (event.target.closest('[data-pay-retry]')) draw(); });
    visitor.then((user) => {
        player = user?.economy ? user : null;
        if (!player) offers = authApi('providers').then((result) => result.body?.data || {});
        // Finished on another device already: that is the game that counts today.
        const game = player?.economy.mystery?.game;
        if (game && !finishedOn(today())) return take(game);
        draw();
    });

    return {
        show(fresh) { open = true; hide(); draw(fresh); },
        hide() { open = false; hide(); }
    };
}
