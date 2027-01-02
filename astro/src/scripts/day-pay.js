import { burst } from './load-effects.js';
import { showLevel } from './levels.js';
// What a finished day of a daily game pays, under its result (Mystery Fighter, Rare Spawn). A signed-in player's games go to the server,
// which plays them again and pays once for each day (lib/rewards.js). A guest sees what is waiting, worked out with the same rules, and
// keeps it by making an account.
import { makeWeek } from './week-place.js';
import { countedToday } from './extreme-diff-remind.js';
import { PAID_DAYS } from '../../../lib/extreme-pay.mjs';
import { preview } from '../lib/device-run.mjs';
import { onThisDevice } from '../lib/extreme-diff-day.mjs';
import { still } from './extreme-diff-show.js';
import { count, say } from '../lib/tongue.mjs';
import { offerJoin, signIns } from './join.js';
import { waitingLine } from './waiting-line.js';
import { authApi, escapeHtml as esc, showReward, paintStreak, scoreVisitor } from './site.js';
import { sfx } from './sfx.js';

// a line whose <a> leads to this address
const linked = (line, href) => line.replace('<a>', `<a class="link" href="${href}">`);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, still ? 0 : ms));

// action: what the server calls the game, and its place in the economy. labels: a word for each part of the pay. rules: { addDays, newSave }.
// today(): the day on screen. finishedOn(day): a finished game on this device, with `saved`, or null. send(game): what the server needs of it.
// same(a, b): is it the same game? markSaved(days): these are on an account now. take(game): the account has another game for today, so
// that one shows. ours(game): the account's game belongs to this page.
export function makeDayPay({ root, action, labels, rules, today, finishedOn, send, same, markSaved, take, ours = () => true }) {
    const panel = root.querySelector('[data-pay]');
    const $ = (selector) => root.querySelector(selector);
    const join = panel.querySelector('[data-pay-part="join"]');
    const week = makeWeek(root, (user) => { player = user; draw(); }, join, tidy);
    let player; // undefined until it is known, then the signed-in player, or null for a guest
    let open = false;
    let sending = null;

    const labelOf = ({ key }, streak) => say(labels[key] || '{n} days in a row', { n: streak });

    // The parts can stand anywhere in the game.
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
        if (!html) return hide();
        part('say');
        $('[data-pay-part="say"]').innerHTML = html;
    }
    function level({ level: at, xp, xpToNext, prestige }, reward) {
        showLevel(root, { level: at, xp, prestige }, reward);
        const top = !Number.isFinite(xpToNext);
        if (!prestige) $('[data-pay-level]').textContent = say('Level {n}', { n: at });
        $('[data-pay-bar]').style.setProperty('--full', top ? 1 : Math.min(1, xp / xpToNext).toFixed(3));
        $('[data-pay-left]').textContent = top ? say('Top level') : `${count(xp)} / ${count(xpToNext)} XP`;
    }
    // Several days at once are added up. Each number drops in, and the total counts up with it.
    // A level gained on the way pays a little too, and has a line of its own.
    async function numbers(days, { coins, xp, levelCoins, newLevel }, fresh) {
        const sum = {};
        for (const { lines } of days) for (const line of lines) sum[line.key] = (sum[line.key] || 0) + line.coins;
        const rows = Object.entries(sum).map(([key, paid]) => [paid, labelOf({ key }, days.at(-1).streak)]);
        if (levelCoins) rows.push([levelCoins, say('Level {n}', { n: newLevel })]);
        const list = $('[data-pay-lines]');
        list.innerHTML = rows.map(([paid, label]) => `<li><b>${count(paid)}</b>${esc(label)}</li>`).join('');
        $('[data-pay-xp]').textContent = `${count(xp)} XP`;
        const total = $('[data-pay-coins]');
        total.textContent = count(coins);
        if (!fresh || still || document.hidden) return;
        if (['rare', 'mystery'].includes(action) && coins) burst(root.querySelector('[data-total], [data-end-title]'), total);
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
        const account = player.economy[action];
        if (!account) return hide();
        // The account's own game of this day. A page left open over midnight still has yesterday's here.
        const theirs = account.game?.day === today() && ours(account.game) ? account.game : null;
        if (theirs && !same(theirs, finishedOn(today()))) return take(theirs);
        const games = waiting(account.last);
        if (!games.length) week.show(player);
        if (!games.length) return theirs ? paid([theirs], theirs, window.ABS_USER, false) : hide();
        const before = { prestige: window.ABS_USER.prestige, level: window.ABS_USER.level, xp: window.ABS_USER.xp, xpToNext: window.ABS_USER.xpToNext };
        note(say('Saving your score…'));
        sending = authApi(action, { method: 'POST', body: { games: games.map(send) } });
        const result = await sending;
        sending = null;
        const reward = result.ok ? result.body.data : null;
        if (!reward) {
            if (!open) return;
            week.hide();
            if (result.status !== 401 && !say('Try again')) return note(say('No connection. Refresh the page.'));
            return note(result.status === 401 ? signIn(say('You’ve been logged out. <a>Log in</a> and this score gets saved.'))
                : `${say('Your score couldn’t be saved to your account.')} <button class="xd-link" type="button" data-pay-retry>${say('Try again')}</button>`);
        }
        markSaved(games.map(({ day }) => day));
        player.economy = reward.economy;
        showReward(reward, $('[data-pay-coins]'), { quiet: true, fly: !['rare', 'mystery'].includes(action) });
        if (!open) return;
        if (!reward.days?.length) return reward.economy[action].game ? settle(false) : hide();
        week.show(player);
        await paid(reward.days, reward, before, fresh);
        level(reward.progression, reward);
        if (reward.levelsGained?.length) sfx.win();
    }
    async function paid(days, sums, now, fresh) {
        part('sum', 'levels');
        level(now);
        const latest = days.at(-1);
        if (latest.day === today()) countedToday(latest.day, latest.streak).catch(() => {});
        await numbers(days, sums, fresh);
    }

    /* ---------------------------------------------------------------- a guest */

    const back = () => encodeURIComponent(location.pathname);
    const signIn = line => linked(line || '<a>' + say('Log in') + '</a>', logIn());
    const logIn = () => `/login?returnTo=${back()}`;
    async function invite(fresh) {
        const games = waiting(null);
        const save = rules.newSave();
        const days = rules.addDays(save, games);
        const own = preview(action, days, today());
        const here = onThisDevice(today());
        paintStreak(here.played || !own.counted ? here : { ...own, played: own.counted }, fresh);
        if (here.played) countedToday(today(), here.streak).catch(() => {});
        if (!days.length) return finishedOn(today())?.saved ? note(signIn(say('This score is on an account. <a>Log in</a> to keep the streak going.'))) : hide();
        const total = (key) => days.reduce((sum, day) => sum + day[key], 0);
        week.show(null);
        document.dispatchEvent(new Event('abs:waiting'));
        part('sum', 'join');
        $('[data-pay-why]').textContent = (own.streak > 1 && say('Make a free account to keep it, and your {n}-day streak.', { n: own.streak })) || say('Make a free account to keep it.');
        week.waits(waitingLine(total('coins'), total('xp')));
        join.toggleAttribute('data-streak', own.streak > 1);
        offerJoin(join, back());
        await numbers(days, { coins: total('coins'), xp: total('xp') }, fresh);
    }

    function hide() { part(); }
    function draw(fresh = false) {
        if (!open || player === undefined) return;
        if (player) settle(fresh);
        else if (window.ABS_UNSURE) note(linked(say('Your score is safe on this device, but the server isn’t answering. <a>Refresh</a> to see what it pays.'), location.pathname) || say('No connection. Refresh the page.'));
        else invite(fresh);
    }
    panel.addEventListener('click', (event) => { if (event.target.closest('[data-pay-retry]')) { week.wait(); draw(); } });
    scoreVisitor.then((user) => {
        player = user?.economy ? user : null;
        if (!player) signIns();
        // Finished on another device already: that is the game that counts today.
        const game = player?.economy[action]?.game;
        if (game && ours(game) && !finishedOn(today())) return take(game);
        draw();
    });
    document.addEventListener('abs:save-scores', () => {
        if (!open && !sending && player?.economy[action] && waiting(player.economy[action].last).length) settle(false);
    });

    return {
        show(fresh) { week.wait(); open = true; hide(); draw(fresh); },
        hide() { week.hide(); open = false; hide(); }
    };
}
