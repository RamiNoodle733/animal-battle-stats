import { scoreVisitor } from './site.js';
import { dayNumber } from '../../../lib/game-day.mjs';

let shown;
let turn = 0;

// Only called by a result screen. A slow download must never land in the next game.
export async function afterRound(anchor) {
    const current = ++turn;
    document.querySelector('[data-round-safe]')?.remove();
    const user = window.ABS_USER || await scoreVisitor;
    if (!user?.needsPassword) return;
    if (!user.vip && (anchor?.parentElement?.querySelector('[data-remind-new]') || Date.now() - Date.parse(user.createdAt) < 60000)) return;
    const stamp = user.vip ? user.id + ':' + dayNumber(Date.now()) : user.id;
    if (shown === stamp) return;
    try { if ((user.vip ? localStorage : sessionStorage).getItem('abs:safe') === stamp) return; } catch { /* use this page */ }
    const { safeName } = await import('./safe-name.js').catch(() => ({}));
    if (!safeName || !anchor?.isConnected || current !== turn) return;
    const slot = document.createElement('div');
    slot.dataset.roundSafe = '';
    anchor.after(slot);
    await safeName(slot);
    if (!slot.getClientRects().length || !user.needsPassword || current !== turn) return slot.remove();
    shown = stamp;
    try { (user.vip ? localStorage : sessionStorage).setItem('abs:safe', stamp); } catch { /* use this page */ }
}
