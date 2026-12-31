import { showLevel } from './levels.js';
// What a party of Don't Wake the Lion pays, under its result. The room signs what somebody did (edge/party-room.mjs) and the server checks
// that and pays (lib/lion.js). A guest keeps the signed games on this device until they make an account.
import { makeWeek } from './week-place.js';
import { GAMES, KEPT_DAYS, paying, payFor } from '../../../lib/lion-pay.mjs';
import { still } from './extreme-diff-show.js';
import { offerJoin, signIns } from './join.js';
import { kept } from './room-link.js';
import { waitingLine } from './waiting-line.js';
import { authApi, showReward, scoreVisitor } from './site.js';
import { sfx } from './sfx.js';

const KEY = 'abs:lion-pay';
const count = (number) => number.toLocaleString('en-US');
// What the room signed, for the numbers on this page. Only the server can tell whether it's real.
const read = (token) => { try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0)))); } catch { return null; } };
const waiting = () => (kept.get('localStorage', KEY) || []).filter((token) => { const game = read(token); return game && Date.now() / 1000 - game.at < KEPT_DAYS * 86400; });
const keep = (tokens) => kept.set('localStorage', KEY, tokens.length ? tokens.slice(-12) : null);

export function makeLionPay(root) {
    const $ = (selector) => root.querySelector(selector);
    const panel = $('[data-pay]');
    const join = panel.querySelector('[data-pay-part="join"]');
    const week = makeWeek(root, (user) => { player = user; draw(); }, join, tidy);
    let player; // undefined until it is known, then the signed-in player, or null for a guest
    let open = false;
    let sending = false;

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
    // The number runs up, slower at the end.
    function numbers({ coins, xp }) {
        const total = $('[data-pay-coins]');
        $('[data-pay-xp]').textContent = `${count(xp)} XP`;
        if (still) { total.textContent = count(coins); return; }
        const start = performance.now();
        const step = (time) => {
            const done = Math.min(1, Math.max(0, time - start) / 900);
            total.textContent = count(Math.round(coins * (1 - (1 - done) ** 3)));
            if (done < 1) requestAnimationFrame(step); else sfx.coin();
        };
        requestAnimationFrame(step);
    }

    async function settle() {
        const tokens = waiting();
        if (sending || !tokens.length) return;
        sending = true;
        const before = { prestige: window.ABS_USER.prestige, level: window.ABS_USER.level, xp: window.ABS_USER.xp, xpToNext: window.ABS_USER.xpToNext };
        if (open) note('Saving it to your account…');
        const result = await authApi('lion', { method: 'POST', body: { games: tokens } });
        sending = false;
        const reward = result.ok ? result.body.data : null;
        if (!reward) week.hide();
        if (!reward && result.status !== 400) {
            if (open) {
                note(result.status === 401 ? `You’ve been logged out. <a class="link" href="/login?returnTo=${encodeURIComponent(location.pathname)}">Log in</a> and it gets saved.`
                    : 'It couldn’t be saved to your account. <button class="xd-link" type="button" data-pay-retry>Try again</button>');
            }
            return;
        }
        keep(waiting().filter((token) => !tokens.includes(token)));
        if (!reward) { if (open) part(); return; }
        showReward(reward, open ? $('[data-pay-coins]') : null, { quiet: open });
        if (!open) return;
        week.show(player);
        if (!reward.coins) { note(`${GAMES} games a day pay, and you’ve had yours. Come back tomorrow for more.`); return; }
        part('sum', 'levels');
        level(before);
        numbers(reward);
        level(reward.progression, reward);
        if (reward.levelsGained?.length) sfx.win();
    }
    function invite() {
        const pays = paying(waiting().map(read)).map(payFor);
        if (!pays.length) { part(); return; }
        const total = (key) => pays.reduce((sum, pay) => sum + pay[key], 0);
        week.show(null, { coins: total('coins'), xp: total('xp') });
        part('sum', 'join');
        $('[data-pay-why]').textContent = pays.length > 1 ? `That’s from your last ${pays.length} games. Make a free account to keep it.` : 'Make a free account to keep it.';
        week.waits(waitingLine(total('coins'), total('xp')));
        offerJoin(join, encodeURIComponent(location.pathname));
        numbers({ coins: total('coins'), xp: total('xp') });
    }
    function draw() {
        if (player === undefined) return;
        if (player) settle();
        else if (!open) return;
        else if (window.ABS_UNSURE) note('It’s safe on this device, but the server isn’t answering. Refresh the page to see your BattlePoints.');
        else invite();
    }
    panel.addEventListener('click', (event) => { if (event.target.closest('[data-pay-retry]')) { week.wait(); draw(); } });
    scoreVisitor.then((user) => {
        player = user?.economy ? user : null;
        if (!player) signIns();
        draw(); // somebody who just made an account is back for what was waiting
    });
    return {
        // The room says it once more to somebody who comes back to the result.
        bring(token) { if (!waiting().includes(token) && !kept.get('sessionStorage', KEY)?.includes(token)) { keep([...waiting(), token]); kept.set('sessionStorage', KEY, [...(kept.get('sessionStorage', KEY) || []), token].slice(-9)); } draw(); },
        show() { week.wait(); open = true; part(); draw(); },
        hide() { week.hide(); open = false; part(); }
    };
}
