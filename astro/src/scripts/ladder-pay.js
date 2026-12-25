// What an Animal Ladder pays (components/AnimalLadder.astro): the day's best one, and every animal somebody climbs with for the first
// time. A signed-in player's ladder goes to the server, which climbs it again (lib/ladder.js, lib/rewards.js). A guest's wait on this
// device until there is an account, so what's on offer grows with every round.
import list from '../../../data/ladder-animals.json';
import { FIRST, PAY, WAITING, meetFirst, newSave, payOut } from '../lib/ladder.mjs';
import { dayNumber, untilNext } from '../lib/extreme-diff-day.mjs';
import { offerJoin, signIns } from './join.js';
import { authApi, showReward, visitor } from './site.js';
import { sfx } from './sfx.js';

const count = (number) => number.toLocaleString('en-US');
const animalsOf = (number) => `${number} new ${number === 1 ? 'animal' : 'animals'}`;
const WAIT = 'abs-ladder-wait';
let inHand = null; // for a browser that keeps nothing
function waiting() {
    let kept = inHand;
    if (!kept) try { kept = JSON.parse(globalThis.localStorage.getItem(WAIT)); } catch { /* storage is blocked */ }
    return Array.isArray(kept) ? kept.filter((ladder) => typeof ladder?.start === 'string' && Array.isArray(ladder.chain) && ladder.chain.length) : [];
}
function keep(ladders) {
    inHand = ladders;
    try {
        if (ladders.length) globalThis.localStorage.setItem(WAIT, JSON.stringify(ladders)); else globalThis.localStorage.removeItem(WAIT);
        inHand = null;
    } catch { /* they stay in hand */ }
}
// The highest one always waits, and every other that has somebody new.
function putAside(ladder) {
    const rows = [...waiting(), ladder].sort((a, b) => b.chain.length - a.chain.length), kept = [];
    let seen = '0';
    for (const row of rows) {
        const now = meetFirst(seen, row.chain, list);
        if (kept.length && !now.fresh.length) continue;
        seen = now.seen;
        kept.push(row);
    }
    keep(kept.slice(0, WAITING));
}

// learn(ladder): what the player's account knows.
export function makeLadderPay({ root, still, learn }) {
    const panel = root.querySelector('[data-pay]');
    const $ = (selector) => panel.querySelector(selector);
    let player; // undefined until it is known, then the signed-in player, or null for a guest
    let shown = null; // the ladder on the end screen
    let invited = false;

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
    function numbers({ coins, xp }) {
        const total = $('[data-pay-coins]');
        $('[data-pay-xp]').textContent = `${count(xp)} XP`;
        total.textContent = count(coins);
        if (still) return;
        const began = performance.now(), ms = Math.min(1100, 300 + coins * 3), who = shown;
        let heard = 0;
        const step = () => {
            if (who !== shown) return;
            const share = Math.min(1, (performance.now() - began) / ms);
            total.textContent = count(Math.round((coins * share) / PAY.coins) * PAY.coins);
            if (share - heard > 0.24) { heard = share; sfx.coin(); }
            if (share < 1) requestAnimationFrame(step);
            else { total.textContent = count(coins); total.animate([{ transform: 'scale(1.3)' }, { transform: 'none' }], { duration: 240, easing: 'ease-out' }); }
        };
        step();
    }
    // Where the coins come from.
    function why({ animals, paid, fresh }) {
        const climb = animals * PAY.coins, first = fresh * FIRST.coins;
        const height = paid ? `${animals} more than your best today` : 'the climb';
        return !climb ? `For ${animalsOf(fresh)}. Your best climb today is ${paid}.` : !first ? `For ${height}.` : `${count(climb)} for ${height}, ${count(first)} for ${animalsOf(fresh)}.`;
    }

    const back = () => encodeURIComponent(location.pathname);
    async function settle(ladders) {
        const here = shown, before = { level: window.ABS_USER.level, xp: window.ABS_USER.xp, xpToNext: window.ABS_USER.xpToNext };
        const { paid = 0, seen = '0' } = player.economy.ladder || {}, today = dayNumber(Date.now());
        if (here && !payOut(ladders, { ...newSave(), day: today, height: paid, best: Infinity, seen }, list, today).more) {
            keep([]);
            return note(paid >= PAY.most ? `That’s all that climbing pays today. A new animal still pays ${FIRST.coins} BattlePoints, and the climb pays again in ${untilNext(Date.now())}.` : `Your best climb today is ${paid}. A higher one pays more, and so does a new animal.`);
        }
        const result = await authApi('ladder', { method: 'POST', body: { ladders } });
        const reward = result.ok ? result.body.data : null;
        if (!reward) {
            if (result.status === 400) keep([]);
            if (!here || here !== shown) return;
            return note(result.status === 401 ? `You’ve been logged out. <a class="link" href="/login?returnTo=${back()}">Log in</a> and it gets saved.`
                : 'It couldn’t be saved to your account. <button class="xd-link" type="button" data-pay-retry>Try again</button>');
        }
        keep([]);
        player.economy = reward.economy;
        learn(reward.economy.ladder || newSave());
        if (reward.ladder) showReward(reward, here && here === shown ? $('[data-pay-coins]') : null, { quiet: Boolean(here) });
        if (!here || here !== shown || !reward.ladder) return;
        part('sum', 'why', 'levels');
        $('[data-pay-part="why"]').textContent = why(reward.ladder);
        level(before);
        numbers(reward);
        level(reward.progression);
        if (reward.levelsGained?.length) sfx.win();
    }
    function invite() {
        const worth = payOut(waiting(), newSave(), list, 0);
        if (invited) return note(`<b>${count(worth.coins)} BattlePoints</b> are waiting for you. <a class="link" href="/signup?returnTo=${back()}">Make a free account</a> to keep them.`);
        invited = true;
        part('sum', 'join');
        offerJoin(panel, back());
        numbers(worth);
    }
    function draw() {
        if (player === undefined || !shown) return;
        if (player) settle(waiting());
        else if (window.ABS_UNSURE) note('It’s safe on this device, but the server isn’t answering. Refresh the page to see your BattlePoints.');
        else invite();
    }
    panel.addEventListener('click', (event) => { if (event.target.closest('[data-pay-retry]')) draw(); });
    visitor.then((user) => {
        player = user?.economy ? user : null;
        if (!player) signIns();
        else if (player.economy.ladder) learn(player.economy.ladder);
        // Somebody who has just made an account comes back to a new ladder: the ones before are saved all the same.
        if (player && !shown && waiting().length) settle(waiting());
        else draw();
    });

    return {
        show(ladder) {
            panel.hidden = true;
            shown = ladder.chain.length ? ladder : null;
            if (!shown) return;
            putAside(ladder);
            draw();
        },
        hide() { shown = null; panel.hidden = true; }
    };
}
