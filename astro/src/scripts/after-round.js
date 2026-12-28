import { scoreVisitor } from './site.js';

let shown = false;
let turn = 0;

// Only called by a result screen. A slow download must never land in the next game.
export async function afterRound(anchor) {
    const current = ++turn;
    document.querySelector('[data-round-safe]')?.remove();
    if (anchor?.parentElement?.querySelector('[data-remind-new]')) return;
    const user = window.ABS_USER || await scoreVisitor;
    if (!user?.needsPassword || shown || Date.now() - Date.parse(user.createdAt) < 60000) return;
    try { if (sessionStorage.getItem('abs:safe') === user.id) return; } catch { /* use this page */ }
    const { safeName } = await import('./safe-name.js').catch(() => ({}));
    if (!safeName || !anchor?.isConnected || current !== turn) return;
    const slot = document.createElement('div');
    slot.dataset.roundSafe = '';
    anchor.after(slot);
    await safeName(slot);
    if (!slot.getClientRects().length || !user.needsPassword || current !== turn) return slot.remove();
    shown = true;
    try { sessionStorage.setItem('abs:safe', user.id); } catch { /* use this page */ }
}
