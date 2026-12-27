import { showLevel } from './levels.js';
// Getting paid for Extreme Diff: the panel on the score screen (components/ExtremeDiff.astro). A signed-in
// player's finished games go to the server, which fights them again and pays (lib/extreme.js, lib/rewards.js).
// A guest sees what is waiting, worked out with the same rules, and keeps it by making an account.
import { makeWeek } from './week-place.js';
import { EXTRA, FEWEST, KEPT_DAYS, STREAK, addGames, newSave, reallyPlayed, streakNow } from '../../../lib/extreme-pay.mjs';
import { canKeep, dropRounds, finished, keepRound, keptRounds, markSaved, roundsFor, saveKey, savedGame, unsaved } from '../lib/extreme-diff-day.mjs';
import { count, say, tongue } from '../lib/tongue.mjs';
import { authApi, escapeHtml as esc, loadAnimalIndex, paintStreak, showReward, tagHtml, toast, visitor, whoNow } from './site.js';
import { pendingKeys, prepareRecord, syncRecord } from './extreme-record.js';
import { sfx } from './sfx.js';
import { offerJoin, signIns } from './join.js';

const linked = (line, href) => line.replace('<a>', `<a class="link" href="${esc(href)}">`);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// What the streak adds the day after a day that made it `streak` long.
export const tomorrowAdds = (streak) => Math.min(STREAK.days, streak) * STREAK.coins;

// scored(day): a finished game on this device as { day, picks, score, grades }, or null.
// restart(): show the game kept on this device again, once it is no longer the one on screen.
// onStreak(account): the player's streak and records, whenever they are known or change.
// onNumber(number): their player number, or null, whenever a save answers.
// friendName(): the player whose link this is, or null.
export function makePay({ root, today, still, scored, restart, onStreak, onNumber, friendName }) {
    prepareRecord(loadAnimalIndex);
    const panel = root.querySelector('[data-pay]');
    const $ = (selector) => panel.querySelector(selector);
    const join = $('[data-pay-part="join"]');
    const brief = root.querySelector('[data-no-paid]');
    function dailyPay(day) {
        brief.hidden = Boolean(extra) || !day?.coins;
        if (brief.hidden) return;
        brief.querySelector('b').textContent = '+' + day.coins + ' BP';
        brief.querySelector('span').textContent = '+' + day.xp + ' XP';
    }
    const week = makeWeek(root, (user) => arrive(user));
    let player; // undefined until it is known, then the signed-in player, or null for a guest
    let open = false; // the score screen is up
    let extra = null; // after an extra round { counts, few }: it pays, or it had too few animals in it. After the day's seven null
    let saving = null; // a save on its way to the server
    let next = null; // the player number a new account gets, while there are any
    let why = ''; // what an account keeps for this guest

    /* ---------------------------------------------------------------- drawing */

    const LINES = ['finish', 'score', 'streak'];
    const lineOf = (rounds) => ({ coins: rounds * EXTRA.coins, label: rounds === 1 ? say('Extra round') : say('{n} extra rounds', { n: rounds }) });
    // One number for each thing that paid, added up over every day being paid at once.
    function linesOf(paid) {
        const sum = {};
        for (const { lines } of paid) for (const { key, coins } of lines) sum[key] = (sum[key] || 0) + coins;
        const last = paid.at(-1);
        const label = {
            finish: paid.length === 1 ? say('All 7 fights') : say('{n} days finished', { n: paid.length }),
            score: say(paid.length === 1 ? 'Your score' : 'Your scores'),
            streak: say('{n} days in a row', { n: last.streak })
        };
        return LINES.filter((key) => sum[key]).map((key) => ({ coins: sum[key], label: label[key] }));
    }
    function level({ level: at, xp, xpToNext }, reward) {
        showLevel(root, { level: at, xp }, reward);
        const top = !Number.isFinite(xpToNext);
        $('[data-pay-level]').textContent = say('Level {n}', { n: at });
        $('[data-pay-bar]').style.setProperty('--full', top ? 1 : Math.min(1, xp / xpToNext).toFixed(3));
        $('[data-pay-left]').textContent = top ? say('Top level') : `${count(xp)} / ${count(xpToNext)} XP`;
    }
    const part = (name) => { const node = $(`[data-pay-part="${name}"]`); node.hidden = false; return node; };
    function clear(state) {
        root.querySelector('[data-ground-win]')?.remove();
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
    function note(html) {
        clear('say');
        const node = part('say');
        node.innerHTML = html;
        tell(node.textContent);
    }

    // Each number drops in and the total counts up with it. `had`: what was there before, when only the last one is new.
    function cover(had = 0) {
        const items = [...$('[data-pay-lines]').children];
        for (const item of had ? items.slice(-1) : items) item.classList.add('wait');
        $('[data-pay-coins]').textContent = count(had);
        return items;
    }
    async function land(lines, total, had = 0) {
        const items = cover(had);
        const sum = $('[data-pay-coins]');
        let so = had;
        for (const [index, item] of items.entries()) {
            if (!item.classList.contains('wait')) continue;
            await pause(index && !had ? 380 : 120);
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
    async function climb(reward) {
        const { levelsGained: gained, progression } = reward;
        const bar = $('[data-pay-bar]');
        const name = $('[data-pay-level]');
        const pace = gained.length > 1 ? 230 : 600;
        bar.style.setProperty('--pace', `${pace}ms`);
        for (const [index, at] of gained.entries()) {
            bar.style.setProperty('--full', 1);
            await pause(pace + 20);
            bar.classList.add('jump');
            bar.style.setProperty('--full', 0);
            name.textContent = say('Level {n}', { n: at });
            if (index === gained.length - 1) sfx.win(); else sfx.select();
            name.animate([{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
            await pause(40);
            bar.classList.remove('jump');
        }
        bar.style.removeProperty('--pace');
        if (open) level(progression, reward);
    }

    // What was just earned, one tap to wear. With nothing new, the next look to play for. Then where it all shows.
    function unlocks(unlocked = []) {
        const { next } = player.economy;
        const short = next && next.price - window.ABS_USER.battlePoints;
        const thing = next && (tongue() === 'en' ? `${next.name} ${next.kind}` : next.name);
        const news = unlocked.length
            ? `<span>${tongue() === 'en' ? `New ${unlocked.length > 1 ? 'looks' : unlocked[0].kind}` : say('New')}</span>${unlocked.map((item) => `<button class="btn btn-sm" type="button" data-wear="${item.id}" data-kind-of="${item.kind}">${esc(item.name)}<i>${say('Wear it')}</i></button>`).join('')}`
            : next ? `<a class="xd-link" href="/rewards#${next.id}">${short > 0 ? say('{bp} BP to the {thing}', { bp: count(short), thing: esc(thing) }) : say('Get the {thing}', { thing: esc(thing) })}</a>` : '';
        $('[data-pay-part="new"]').innerHTML = `${news}<a class="xd-link" href="/profile">${say('Your profile')}</a>`;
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
        node.innerHTML = numberHtml(number, [say('You’re Player {n}', { n: number }), say('One of the first 100 to finish with an account. It’s yours for good.')]);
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
        const node = join.querySelector('[data-join-why]');
        const number = !extra && next;
        node.classList.toggle('xd-number', Boolean(number));
        node.innerHTML = number ? numberHtml(next, [say('You’d be Player {n}', { n: next }), `${esc(why)} ${say('Only the first 100 people get a number.')}`]) : esc(why);
    }

    /* ---------------------------------------------------------------- a signed-in player */

    async function send(games, rounds, fresh) {
        const ready = pendingKeys();
        // The score finishes counting up while the server works.
        saving = Promise.all([authApi('extreme', { method: 'POST', body: { games, rounds } }), fresh && !still ? pause(1000) : null]);
        const [result] = await saving;
        saving = null;
        const reward = result.ok ? result.body.data : null;
        if (reward || result.status === 400) {
            dropRounds(rounds);
            syncRecord(authApi, ready);
        }
        if (reward) {
            markSaved(games);
            player.economy = reward.economy;
            onStreak(reward.economy.extreme);
            if (games.length) onNumber(reward.number);
        }
        return { reward, status: result.status };
    }

    // The account's own game for today takes the place of the one on this device. False when storage is blocked.
    function keep(game) {
        try {
            const elsewhere = !finished(savedGame(today));
            localStorage.setItem(saveKey(today), JSON.stringify({ picks: game.picks, startedAt: null, score: game.score, saved: true, ...(elsewhere && { elsewhere }) }));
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
        if (!extra && theirs()) return restart();
        const games = unsaved(account.last, today);
        const rounds = roundsFor(account);
        if (!rounds.length && !games.length && (extra || account.game)) syncRecord(authApi);
        if (extra && !rounds.length && !games.length) {
            week.show(player);
            return account.extra ? unpaid() : hide();
        }
        // A browser that keeps nothing still has the game that just ended.
        const now = savedGame(today) ? null : scored(today);
        if (now && account.last !== today && reallyPlayed(now.grades)) games.push({ day: today, picks: now.picks });
        if (!games.length && !rounds.length && !account.game && savedGame(today)?.saved) {
            // Saved in another tab since this page was opened, so the account has to be asked what it paid.
            note(say('Getting what it paid…'));
            const user = await whoNow();
            if (!open) return;
            return user?.economy?.extreme ? arrive(user) : note(say('This score is saved to your account.'));
        }
        if (!games.length && !rounds.length) return account.game ? paidAlready(account.game) : note(say('Send in at least 4 animals and the day pays BattlePoints and XP.'));
        const before = { level: window.ABS_USER.level, xp: window.ABS_USER.xp, xpToNext: window.ABS_USER.xpToNext };
        note(say('Saving your score…'));
        panel.dataset.pay = 'saving';
        const { reward, status } = await send(games, rounds, fresh);
        if (!open) return;
        if (!reward) {
            week.hide();
            if (extra && status === 400) return hide();
            return note(status === 401
                ? linked(say('You’ve been logged out. <a>Log in</a> and this score gets saved.'), loginLink())
                : `${say(savedGame(today) ? 'Your score is safe on this device, but it couldn’t be saved to your account.' : 'Your score couldn’t be saved to your account.')} <button class="xd-link" type="button" data-retry>${say('Try again')}</button>`);
        }
        if (!extra && theirs()) return restart();
        const paid = (reward.days || []).filter((day) => day.coins);
        dailyPay(paid.find(({ day }) => day === today) || reward.economy.extreme.game);
        if (extra || paid.length || reward.rounds) week.show(player);
        if (extra && !paid.length && !reward.rounds) return hide();
        if (!paid.length && !reward.rounds) return reward.economy.extreme.game ? paidAlready(reward.economy.extreme.game)
            : note(linked(say('These fights are from an earlier day, so they don’t pay any more. <a>Play today’s</a>'), location.pathname));
        const lines = paid.length ? linesOf(paid) : [];
        if (reward.rounds) lines.push(lineOf(reward.rounds.rounds.length));
        if (reward.levelCoins) lines.push({ coins: reward.levelCoins, label: say('Level {n}', { n: reward.newLevel }) });
        clear('paid');
        numbers(lines, reward.xp, reward.coins);
        part('levels');
        level(before);
        const tag = isNews(reward.number) && tellNumber(reward.number);
        part('new').innerHTML = '';
        if (!still) await land(lines, reward.coins);
        showReward(reward, $('[data-pay-coins]'), { quiet: true });
        if (!open) return;
        if (still) level(reward.progression, reward);
        else await climb(reward);
        if (tag) await landNumber(tag, reward.number);
        unlocks(reward.unlocked);
        tell(say('You earned {bp} BattlePoints and {xp} XP. You are level {n}.', { bp: count(reward.coins), xp: count(reward.xp), n: reward.progression.level }) + (tag ? ` ${say('You’re Player {n}', { n: reward.number })}.` : ''));
    }

    function paidAlready(game) {
        week.show(player);
        dailyPay(game);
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
        week.show(null);
        const kept = [];
        for (let day = Math.max(0, today - KEPT_DAYS + 1); day <= today; day += 1) {
            const game = finished(savedGame(day)) ? scored(day) : null;
            if (game) kept.push(game);
        }
        const save = newSave();
        addGames(save, kept, today);
        // A game that is on an account already gives a new one nothing, no longer streak either.
        const free = newSave();
        const own = kept.filter(({ day }) => !savedGame(day).saved);
        const paid = addGames(free, own, today).filter(({ coins }) => coins);
        dailyPay(paid.find(({ day }) => day === today));
        const rounds = canKeep() ? keptRounds().wait.length : 0;
        if (!paid.length && !rounds) {
            if (extra) return extra.few ? unpaid() : hide();
            return note(!kept.length ? say('Your browser isn’t letting this site save anything, so this score can’t be kept.')
                : kept.some(({ day }) => savedGame(day).saved) ? linked(say('This score is on an account. <a>Log in</a> to keep the streak going.'), loginLink())
                : say('Send in at least 4 animals and the day counts.'));
        }
        const { streak: here, saving: missed } = streakNow(save, today);
        paintStreak({ streak: here, saving: missed, played: save.last === today }, fresh);
        const { streak } = streakNow(free, today);
        const total = (key) => paid.reduce((sum, day) => sum + day[key], rounds * EXTRA[key]);
        const lines = paid.length ? linesOf(paid) : [];
        if (rounds) lines.push(lineOf(rounds));
        clear('guest');
        numbers(lines, total('xp'), total('coins'));
        join.hidden = false;
        why = extra ? say(rounds < EXTRA.most ? 'Make a free account to keep it.' : 'That’s the most that can wait here. Make a free account to keep it.') : (streak > 1 ? say('Make a free account to keep it, and your {n}-day streak.', { n: streak })
            : friendName() ? say('Make a free account to keep it and take on {name} every day.', { name: friendName() }) : say('Make a free account to keep it and start your streak.'))
            // An account with a save of its own only takes the last two days (lib/extreme-pay.mjs).
            + (own.length < kept.length || paid.some(({ day }) => day < today - 1) ? ` ${say('An account you already have takes today’s and yesterday’s scores.')}` : '');
        drawJoin();
        offerJoin(join, back());
        if (fresh && !still && (!extra || extra.counts)) {
            // An extra round drops onto what is waiting already.
            const had = extra ? total('coins') - EXTRA.coins : 0;
            cover(had);
            if (had) $('[data-pay-xp]').textContent = `${count(total('xp') - EXTRA.xp)} XP`;
            await pause(1000);
            if (open) await land(lines, total('coins'), had);
            $('[data-pay-xp]').textContent = `${count(total('xp'))} XP`;
        }
        document.dispatchEvent(new CustomEvent('abs:waiting')); // the level in the header goes up with it
        tell(say('{bp} BattlePoints and {xp} XP are waiting for you.', { bp: count(total('coins')), xp: count(total('xp')) }));
    }

    /* ---------------------------------------------------------------- the page */

    function hide() { panel.hidden = true; root.querySelector('[data-ground-win]')?.remove(); }
    // Why an extra round pays nothing.
    const unpaid = () => note(say(extra.few ? 'Send in at least 4 animals and an extra round pays.' : 'The first {n} extra rounds a day pay. New ones tomorrow.', { n: EXTRA.most }));

    function draw(fresh = false) {
        if (!open || player === undefined) return;
        if (player) settle(fresh);
        // Nobody answered, so this may be a player with an account already.
        else if (window.ABS_UNSURE) note(linked(say(savedGame(today) ? 'Your score is safe on this device, but the server isn’t answering. <a>Refresh</a> to see what it pays.' : 'The server isn’t answering. <a>Refresh</a> to see what it pays.'), location.pathname + location.search));
        else invite(fresh);
    }

    // How many extra rounds still pay today. A guest's wait on the device, so not where nothing can be kept.
    const more = () => (player ? player.economy.extreme.extra?.left || 0 : canKeep() ? EXTRA.most : 0) - keptRounds().wait.length;

    // The account decides what today looks like: a game finished on another device shows here too, and one
    // that somebody else on this device has already saved makes room for this player's own.
    async function arrive(user) {
        const { game, last } = user.economy.extreme;
        const here = savedGame(today);
        const playing = !['intro', 'guess', 'over'].includes(root.dataset.phase);
        player = user;
        onStreak(user.economy.extreme);
        const same = here?.picks.join() === game?.picks.join();
        // The server has this very game, only its answer got lost on the way here. It isn't free for another account.
        if (game?.day === today && same && !here.saved) keep(game);
        if (game?.day === today && !same) {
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
        const rounds = roundsFor(user.economy.extreme);
        if (!games.length && !rounds.length) return syncRecord(authApi);
        const { reward } = await send(games, rounds, false);
        if (reward) showReward(reward, root.querySelector('[data-play]'));
    }
    visitor.then((user) => {
        if (user?.economy?.extreme) return arrive(user);
        if (user) return; // an answer without the streak in it: nothing here to show
        player = null;
        signIns();
        draw();
    });

    panel.addEventListener('click', async (event) => {
        if (event.target.closest('[data-retry]')) {
            week.wait();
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
            return toast(result.body.error || say('That did not work. Try again.'));
        }
        sfx.select();
        for (const other of panel.querySelectorAll(`[data-kind-of="${wear.dataset.kindOf}"]`)) {
            other.disabled = other === wear;
            other.querySelector('i').textContent = say(other === wear ? 'Wearing it' : 'Wear it');
        }
    });

    return {
        // The score screen is up. `fresh`: the last fight just ended, so everything lands one by one.
        show(fresh) { week.wait(); [open, extra] = [true, null]; hide(); draw(fresh); },
        // The same after an extra round. { round, picks, score }
        extra(played, fresh) {
            open = true;
            week.wait();
            keepRound(played, more() > 0);
            extra = { counts: keptRounds().wait.some(({ round }) => round === played.round), few: played.picks.filter(Boolean).length < FEWEST };
            hide();
            draw(fresh);
        },
        moveJoin(target) {
            if (target && !target.contains(join)) {
                target.append(join);
                join.hidden = false;
                offerJoin(join, target.closest('.xd-guess') ? encodeURIComponent(location.pathname + location.search + '#guess') : back());
            } else if (!target && !panel.contains(join)) {
                $('[data-pay-status]').before(join);
                join.hidden = panel.dataset.pay !== 'guest';
            }
        },
        more,
        hide() { week.hide(); open = false; hide(); },
        next(number) { next = number; if (why) drawJoin(); }
    };
}
