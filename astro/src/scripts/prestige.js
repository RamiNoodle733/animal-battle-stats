import { PRIZE, paintBadge } from '../lib/prize.mjs';
import { landing } from '../lib/round-end.mjs';
import { medalEffects } from './round-end.js';
import { authApi, showReward } from './site.js';
import '../styles/prestige.css';

const count = n => n.toLocaleString('en-US');
const colors = ['', 'red', 'green', 'blue', 'purple', 'white'];

function celebrate(dialog, data, coins) {
    const stage = dialog.querySelector('section');
    stage.innerHTML = `<div class="land"><span class="pf-level"></span></div>
        <h2 id="prestige-title">Prestige ${data.prestige}</h2>
        ${coins ? `<strong>+${count(coins)} BattlePoints</strong>` : ''}
        <button class="btn btn-gold" type="button">Done</button>`;
    const badge = stage.querySelector('.pf-level');
    const done = stage.querySelector('button');
    done.onclick = () => dialog.close();
    done.focus();
    paintBadge(badge, data.level, data.prestige);
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches || document.hidden) return;
    const effects = medalEffects();
    const place = badge.parentElement;
    badge.textContent = 1;
    effects.drop(place, badge);
    let frame;
    const timer = setTimeout(() => {
        effects.impact(place, badge);
        const start = performance.now();
        function tick(now) {
            const fraction = Math.min(1, (now - start) / 700);
            badge.textContent = 1 + Math.round((data.level - 1) * Math.max(0, fraction));
            if (fraction < 1) frame = requestAnimationFrame(tick);
        }
        frame = requestAnimationFrame(tick);
    }, landing(0)[1].at);
    const finish = () => {
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        effects.cancel();
        badge.textContent = data.level;
        motion.removeEventListener?.('change', finish);
    };
    motion.addEventListener?.('change', finish);
    dialog.addEventListener('close', finish, { once: true });
}

export async function openPrestige(player, saved) {
    const next = player.nextPrestige;
    const color = colors[Math.min(next.prestige, 5)];
    const change = next.prestige > 5 ? 'stays white' : 'turns ' + color;
    const dialog = document.createElement('dialog');
    dialog.className = 'prestige';
    dialog.setAttribute('aria-labelledby', 'prestige-title');
    dialog.innerHTML = `<section>
        <h2 id="prestige-title">${next.bonus ? 'Prestige' : `Your prestige ${next.prestige} badge is ready.`}</h2>
        <div><span class="pf-level"></span><span aria-hidden="true">→</span><span class="pf-level"></span></div>
        <p>${next.bonus ? `Your badge ${change} and your level starts again.` : 'Your level starts again. You already got the 1,000 BattlePoints.'}</p>
        <p>You keep everything else: places, BattlePoints, cards and records.</p>
        ${player.xp ? `<p>Your ${count(player.xp)} extra XP count, so you start at level ${next.level}.</p>` : ''}
        ${next.bonus + next.levelCoins ? `<strong><img src="${PRIZE.coin.small}" alt="" width="26" height="26">+${count(next.bonus + next.levelCoins)} BattlePoints</strong>` : ''}
        <p role="alert" hidden></p>
        <div><button type="button" class="btn btn-gold">Prestige</button>
        <button type="button" class="btn">Not now</button></div>
    </section>`;
    const [before, after] = dialog.querySelectorAll('.pf-level');
    paintBadge(before, player.level, player.prestige);
    paintBadge(after, next.level, next.prestige);
    const [confirm, cancel] = dialog.querySelectorAll('button');
    const error = dialog.querySelector('[role=alert]');
    document.body.append(dialog);
    const closed = new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
    if (dialog.showModal) dialog.showModal();
    else {
        dialog.setAttribute('open', '');
        dialog.close = () => dialog.dispatchEvent(new Event('close'));
        dialog.onkeydown = e => { if (e.key === 'Escape') dialog.close(); };
        confirm.focus();
    }
    cancel.onclick = () => dialog.close();
    dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
    let saving;
    confirm.onclick = () => {
        confirm.disabled = true;
        error.hidden = true;
        saving = authApi('prestige', { method: 'POST', body: { expectedPrestige: next.prestige } }).then(({ ok, body }) => {
            if (!ok || !body.success || !body.data) {
                error.textContent = 'Couldn’t save. Refresh your profile and try again.';
                error.hidden = false;
                confirm.disabled = false;
                return;
            }
            const { data, coins } = body;
            Object.assign(window.ABS_USER, data, { coins: data.battlePoints, nextPrestige: data.nextPrestige });
            saved(data);
            if (dialog.isConnected) celebrate(dialog, data, coins);
            showReward({ progression: data, wallet: data.battlePoints, coins }, dialog.querySelector('.pf-level'),
                { quiet: true, fly: dialog.isConnected });
        });
    };
    await closed;
    dialog.remove();
    await saving;
}
