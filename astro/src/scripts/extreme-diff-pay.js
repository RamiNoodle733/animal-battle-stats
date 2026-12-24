// Getting paid for Extreme Diff: the panel on the score screen (components/ExtremeDiff.astro). A signed-in
// player's finished games go to the server, which fights them again and pays (lib/extreme.js, lib/rewards.js).
// A guest sees what is waiting, worked out with the same rules, and keeps it by making an account.
import { KEPT_DAYS, STREAK, addGames, newSave, reallyPlayed, streakNow } from '../../../lib/extreme-pay.mjs';
import { finished, markSaved, saveKey, savedGame, unsaved } from '../lib/extreme-diff-day.mjs';
import { authApi, escapeHtml as esc, paintStreak, showReward, tagHtml, toast, visitor, whoNow } from './site.js';
import { sfx } from './sfx.js';

const count = (value) => Number(value || 0).toLocaleString('en-US');
const days = (value) => `${value} day${value === 1 ? '' : 's'}`;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// What the streak adds the day after a day that made it `streak` long.
export const tomorrowAdds = (streak) => Math.min(STREAK.days, streak) * STREAK.coins;

// scored(day): a finished game on this device as { day, picks, score, grades }, or null.
// restart(): show the game kept on this device again, once it is no longer the one on screen.
// onStreak(account): the player's streak and records, whenever they are known or change.
// onNumber(number): their player number, or null, whenever a save answers.
// friendName(): the player whose link this is, or null.
export function makePay({ root, today, still, scored, restart, onStreak, onNumber, friendName }) {
    const panel = root.querySelector('[data-pay]');
    const $ = (selector) => panel.querySelector(selector);
    let player; // undefined until it is known, then the signed-in player, or null for a guest
    let open = false; // the score screen is up
    let saving = null; // a save on its way to the server
    let offers = null; // which sign-ins are set up
    let next = null; // the player number a new account gets, while there are any
    let why = ''; // what an account keeps for this guest

    /* ---------------------------------------------------------------- drawing */

    const LINES = { finish: 'All 7 fights', score: 'Your score', streak: '' };
    // One number for each thing that paid, added up over every day being paid at once.
    function linesOf(paid) {
        const sum = {};
        for (const { lines } of paid) for (const { key, coins } of lines) sum[key] = (sum[key] || 0) + coins;
        const last = paid.at(-1);
        return Object.keys(LINES).filter((key) => sum[key]).map((key) => ({
            coins: sum[key],
            label: key === 'streak' ? `${days(last.streak)} in a row` : paid.length === 1 ? LINES[key] : key === 'finish' ? `${days(paid.length)} finished` : 'Your scores'
        }));
    }
    function level({ level: at, xp, xpToNext }) {
        const top = !Number.isFinite(xpToNext);
        $('[data-pay-level]').textContent = `Level ${at}`;
        $('[data-pay-bar]').style.setProperty('--full', top ? 1 : Math.min(1, xp / xpToNext).toFixed(3));
        $('[data-pay-left]').textContent = top ? 'Top level' : `${count(xp)} / ${count(xpToNext)} XP`;
    }
    const part = (name) => { const node = $(`[data-pay-part="${name}"]`); node.hidden = false; return node; };
    function clear(state) {
        panel.dataset.pay = state;
        panel.hidden = false;
        for (const node of panel.querySelectorAll('[data-pay-part]')) node.hidden = true;
    }
    function numbers(lines, xp, coins) {
        part('sum');
        $('[data-pay-lines]').innerHTML = lines.map((line) => `<li><b>${count(line.coins)}</b>${esc(line.label)}</li>`).join('');
        $('[data-pay-coins]').textContent = count(coins);
        $('[data-pay-xp]').textContent = `${count(xp)} XP`;
    }
    // For a screen reader. The panel may only just have appeared, so this comes a moment later.
    const tell = (words) => setTimeout(() => { $('[data-pay-status]').textContent = words; }, 100);
    function say(html) {
        clear('say');
        const node = part('say');
        node.innerHTML = html;
        tell(node.textContent);
    }

    // Each number drops in and the total counts up with it.
    async function land(lines, total) {
        const items = [...$('[data-pay-lines]').children];
        const sum = $('[data-pay-coins]');
        for (const item of items) item.classList.add('wait');
        sum.textContent = '0';
        let so = 0;
        for (const [index, item] of items.entries()) {
            await pause(index ? 380 : 120);
            item.classList.remove('wait');
            item.animate([{ transform: 'translateY(-22px) scale(1.7)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 190, easing: 'ease-in' });
            so += lines[index].coins;
            await pause(170);
            sfx.coin();
            sum.textContent = count(index === items.length - 1 ? total : so);
            sum.animate([{ transform: 'scale(1.28)' }, { transform: 'none' }], { duration: 240, easing: 'ease-out' });
        }
    }

    // The bar fills once for every level gained, then stops where the XP really stands.
    async function climb({ levelsGained: gained, progression }) {
        const bar = $('[data-pay-bar]');
        const name = $('[data-pay-level]');
        const pace = gained.length > 1 ? 230 : 600;
        bar.style.setProperty('--pace', `${pace}ms`);
        for (const [index, at] of gained.entries()) {
            bar.style.setProperty('--full', 1);
            await pause(pace + 20);
            bar.classList.add('jump');
            bar.style.setProperty('--full', 0);
            name.textContent = `Level ${at}`;
            if (index === gained.length - 1) sfx.win(); else sfx.select();
            name.animate([{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
            await pause(40);
            bar.classList.remove('jump');
        }
        bar.style.removeProperty('--pace');
        level(progression);
    }

    // What was just earned, one tap to wear. With nothing new, the next look to play for. Then where it all shows.
    function unlocks(unlocked = []) {
        const { next } = player.economy;
        const short = next && next.price - window.ABS_USER.battlePoints;
        const news = unlocked.length
            ? `<span>New ${unlocked.length > 1 ? 'looks' : unlocked[0].kind}</span>${unlocked.map((item) => `<button class="btn btn-sm" type="button" data-wear="${item.id}" data-kind-of="${item.kind}">${esc(item.name)}<i>Wear it</i></button>`).join('')}`
            : next ? `<a class="xd-link" href="/rewards#${next.id}">${short > 0 ? `${count(short)} BP to` : 'Get'} the ${esc(next.name)} ${next.kind}</a>` : '';
        $('[data-pay-part="new"]').innerHTML = `${news}<a class="xd-link" href="/profile">Your profile</a>`;
    }

    /* ---------------------------------------------------------------- "Player 37" */

    // One of the first 100 (lib/player-numbers.js). Said once on a device, and after that it's on their profile.
    const TOLD = 'abs-player-number';
    const numberHtml = (number, words) => `${tagHtml(number)}<p><strong>${words[0]}</strong>${words[1]}</p>`;
    function isNews(number) {
        try { return Boolean(number) && localStorage.getItem(TOLD) !== String(number); } catch { return false; }
    }
    function tellNumber(number) {
        const node = part('number');
        node.innerHTML = numberHtml(number, [`You’re Player ${number}`, 'One of the first 100 to finish with an account. It’s yours for good.']);
        node.classList.toggle('wait', !still);
        return node;
    }
    async function landNumber(node, number) {
        node.classList.remove('wait');
        try { localStorage.setItem(TOLD, number); } catch { /* storage is blocked */ }
        if (still) return;
        sfx.crit();
        node.lastElementChild.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 120, fill: 'backwards' });
        await node.firstElementChild.animate([{ transform: 'scale(3.4) rotate(-16deg)', opacity: 0 }, { transform: 'scale(.94) rotate(3deg)', opacity: 1, offset: .7 }, { transform: 'none' }], { duration: 340, easing: 'ease-in' }).finished;
    }
    function drawJoin() {
        const node = $('[data-join-why]');
        node.classList.toggle('xd-number', Boolean(next));
        node.innerHTML = next ? numberHtml(next, [`You’d be Player ${next}`, `${esc(why)} Only the first 100 people get a number.`]) : esc(why);
    }

    /* ---------------------------------------------------------------- a signed-in player */

    async function send(games, fresh) {
        // The score finishes counting up while the server works.
        saving = Promise.all([authApi('extreme', { method: 'POST', body: { games } }), fresh && !still ? pause(1000) : null]);
        const [result] = await saving;
        saving = null;
        const reward = result.ok ? result.body.data : null;
        if (reward) {
            markSaved(games);
            player.economy = reward.economy;
            onStreak(reward.economy.extreme);
            onNumber(reward.number);
        }
        return { reward, status: result.status };
    }

    // The account's own game for today takes the place of the one on this device. False when storage is blocked.
    function keep(game) {
        try {
            localStorage.setItem(saveKey(today), JSON.stringify({ picks: game.picks, startedAt: null, score: game.score, saved: true }));
            return true;
        } catch { return false; }
    }

    // Today was finished on another device before this game ended. That one was paid, so that one shows.
    function theirs() {
        const { game } = player.economy.extreme;
        return game?.day === today && game.picks.join() !== scored(today)?.picks.join() && keep(game);
    }

    async function settle(fresh) {
        if (saving) {
            await saving;
            if (!open) return;
        }
        const account = player.economy.extreme;
        if (theirs()) return restart();
        const games = unsaved(account.last, today);
        // A browser that keeps nothing still has the game that just ended.
        const now = savedGame(today) ? null : scored(today);
        if (now && account.last !== today && reallyPlayed(now.grades)) games.push({ day: today, picks: now.picks });
        if (!games.length && !account.game && savedGame(today)?.saved) {
            // Saved in another tab since this page was opened, so the account has to be asked what it paid.
            say('Getting what it paid…');
            const user = await whoNow();
            if (!open) return;
            return user?.economy?.extreme ? arrive(user) : say('This score is saved to your account.');
        }
        if (!games.length) return account.game ? paidAlready(account.game) : say('Send in at least 4 animals and the day pays BattlePoints and XP.');
        const before = { level: window.ABS_USER.level, xp: window.ABS_USER.xp, xpToNext: window.ABS_USER.xpToNext };
        say('Saving your score…');
        panel.dataset.pay = 'saving';
        const { reward, status } = await send(games, fresh);
        if (!open) return;
        if (!reward) {
            return say(status === 401
                ? `You’ve been logged out. <a class="link" href="${loginLink()}">Log in</a> and this score gets saved.`
                : `${savedGame(today) ? 'Your score is safe on this device, but it couldn’t be saved to your account.' : 'Your score couldn’t be saved to your account.'} <button class="xd-link" type="button" data-retry>Try again</button>`);
        }
        if (theirs()) return restart();
        const paid = (reward.days || []).filter((day) => day.coins);
        if (!paid.length) return reward.economy.extreme.game ? paidAlready(reward.economy.extreme.game)
            : say(`These fights are from an earlier day, so they don’t pay any more. <a class="link" href="${esc(location.pathname)}">Play today’s</a>`);
        const lines = linesOf(paid);
        if (reward.levelCoins) lines.push({ coins: reward.levelCoins, label: `Level ${reward.newLevel}` });
        clear('paid');
        numbers(lines, reward.xp, reward.coins);
        part('levels');
        level(before);
        const tag = isNews(reward.number) && tellNumber(reward.number);
        part('new').innerHTML = '';
        if (!still) await land(lines, reward.coins);
        showReward(reward, $('[data-pay-coins]'), { quiet: true });
        if (still) level(reward.progression);
        else await climb(reward);
        if (tag) await landNumber(tag, reward.number);
        unlocks(reward.unlocked);
        tell(`You earned ${count(reward.coins)} BattlePoints and ${count(reward.xp)} XP. You are level ${reward.progression.level}.${tag ? ` You’re Player ${reward.number}, one of the first 100.` : ''}`);
    }

    function paidAlready(game) {
        clear('paid');
        numbers(linesOf([game]), game.xp, game.coins);
        part('levels');
        level(window.ABS_USER);
        part('new').innerHTML = '';
        unlocks();
    }

    /* ---------------------------------------------------------------- a guest */

    const back = () => encodeURIComponent(location.pathname + location.search);
    const loginLink = () => `/login?returnTo=${back()}`;

    async function invite(fresh) {
        const kept = [];
        for (let day = Math.max(0, today - KEPT_DAYS + 1); day <= today; day += 1) {
            const game = finished(savedGame(day)) ? scored(day) : null;
            if (game) kept.push(game);
        }
        const save = newSave();
        const paid = addGames(save, kept, today).filter(({ day, coins }) => coins && !savedGame(day).saved);
        if (!paid.length) {
            return say(!kept.length ? 'Your browser isn’t letting this site save anything, so this score can’t be kept.'
                : kept.some(({ day }) => savedGame(day).saved) ? `This score is on an account. <a class="link" href="${loginLink()}">Log in</a> to keep the streak going.`
                : 'Send in at least 4 animals and the day counts.');
        }
        const { streak, saving: missed } = streakNow(save, today);
        paintStreak({ streak, saving: missed, played: save.last === today }, fresh);
        const total = (key) => paid.reduce((sum, day) => sum + day[key], 0);
        const lines = linesOf(paid);
        clear('guest');
        numbers(lines, total('xp'), total('coins'));
        part('join');
        why = (streak > 1 ? `Make a free account to keep it, and your ${streak}-day streak.`
            : friendName() ? `Make a free account to keep it and take on ${friendName()} every day.` : 'Make a free account to keep it and start your streak.')
            // An account with a save of its own only takes the last two days (lib/extreme-pay.mjs).
            + (paid.some(({ day }) => day < today - 1) ? ' An account you already have takes today’s and yesterday’s scores.' : '');
        drawJoin();
        $('[data-join-email]').href = `/signup?returnTo=${back()}`;
        $('[data-join-login]').href = loginLink();
        for (const link of panel.querySelectorAll('[data-join-with]')) {
            link.href = `/api/auth?action=${link.dataset.joinWith}-start&returnTo=${back()}`;
            offers.then((offered) => { link.hidden = !offered[link.dataset.joinWith]; });
        }
        if (fresh && !still) {
            for (const item of $('[data-pay-lines]').children) item.classList.add('wait');
            $('[data-pay-coins]').textContent = '0';
            await pause(1000);
            await land(lines, total('coins'));
        }
        tell(`${count(total('coins'))} BattlePoints and ${count(total('xp'))} XP are waiting for you.`);
    }

    /* ---------------------------------------------------------------- the page */

    function hide() { panel.hidden = true; }

    function draw(fresh = false) {
        if (!open || player === undefined) return;
        if (player) settle(fresh);
        // Nobody answered, so this may be a player with an account already.
        else if (window.ABS_UNSURE) say(`${savedGame(today) ? 'Your score is safe on this device, but the' : 'The'} server isn’t answering. <a class="link" href="${esc(location.pathname + location.search)}">Refresh</a> to see what it pays.`);
        else invite(fresh);
    }

    // The account decides what today looks like: a game finished on another device shows here too, and one
    // that somebody else on this device has already saved makes room for this player's own.
    async function arrive(user) {
        const { game, last } = user.economy.extreme;
        const here = savedGame(today);
        const playing = !['intro', 'over'].includes(root.dataset.phase);
        player = user;
        onStreak(user.economy.extreme);
        if (game?.day === today && here?.picks.join() !== game.picks.join()) {
            keep(game);
            // A fight or a verdict on screen is left alone: the next button finds the game that counts.
            return root.dataset.phase === 'verdict' ? undefined : restart();
        }
        if (!game && !playing && here?.saved) {
            try { localStorage.removeItem(saveKey(today)); } catch { /* storage is blocked */ }
            return restart();
        }
        // The score screen saves everything, now or once it is up.
        if (open || playing || finished(here)) return draw();
        // Nothing finished today, but an earlier game may still be waiting to be saved.
        const games = unsaved(last, today);
        if (!games.length) return;
        const { reward } = await send(games, false);
        if (reward) showReward(reward, root.querySelector('[data-play]'));
    }
    visitor.then((user) => {
        if (user?.economy?.extreme) return arrive(user);
        if (user) return; // an answer without the streak in it: nothing here to show
        player = null;
        offers = authApi('providers').then((result) => result.body?.data || {});
        draw();
    });

    panel.addEventListener('click', async (event) => {
        if (event.target.closest('[data-retry]')) {
            panel.focus({ preventScroll: true });
            return draw();
        }
        const wear = event.target.closest('[data-wear]');
        if (!wear) return;
        wear.disabled = true;
        const result = await authApi('equip', { method: 'POST', body: { kind: wear.dataset.kindOf, item: wear.dataset.wear } });
        if (!result.ok) {
            wear.disabled = false;
            sfx.error();
            return toast(result.body.error || 'That did not work. Try again.');
        }
        sfx.select();
        for (const other of panel.querySelectorAll(`[data-kind-of="${wear.dataset.kindOf}"]`)) {
            other.disabled = other === wear;
            other.querySelector('i').textContent = other === wear ? 'Wearing it' : 'Wear it';
        }
    });

    return {
        // The score screen is up. `fresh`: the last fight just ended, so everything lands one by one.
        show(fresh) { open = true; hide(); draw(fresh); },
        hide() { open = false; hide(); },
        next(number) { next = number; if (why) drawJoin(); }
    };
}
