// The codes on the page of somebody else's Roblox game: a tap copies one. Where a browser doesn't allow that, the code stands there selected.
import { COUNTED, ONCE } from '../lib/counted.mjs';
import { measure } from './analytics.js';

const box = document.querySelector('[data-game-codes]');
const name = 'codes_' + box.dataset.gameCodes + '_copy';
COUNTED.add(name);
ONCE.add(name);

// Once per visit and game.
function count() {
    try {
        if (sessionStorage.getItem(name)) return;
        sessionStorage.setItem(name, '1');
    } catch { /* Storage is blocked: once per page. */ }
    measure(name);
}

box.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const code = button.parentElement.querySelector('code');
    let copied = true;
    try { await navigator.clipboard.writeText(code.textContent); } catch {
        getSelection().selectAllChildren(code);
        copied = document.execCommand?.('copy');
    }
    // Only the last one is on the clipboard.
    for (const one of box.querySelectorAll('button')) {
        one.querySelector('[data-say]').textContent = one !== button ? 'Copy' : copied ? 'Copied' : 'Selected';
        one.classList.toggle('done', one === button);
    }
    if (copied) count();
});
