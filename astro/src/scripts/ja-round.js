// Loaded on a tap, never on the start or results screen. The book comes in this chunk so a
// fresh device can use the one lookup for the same public sign-up choices as the daily result.
import best from '../../../data/rare/abroad/ja/best.json';
import words from '../../../data/vip/ja.json';
import { dayNumber } from '../../../lib/game-day.mjs';
import { answerRows } from '../lib/ja-answers.mjs';
import { countOnce } from '../lib/ja-key.mjs';
import { COUNTED } from '../lib/counted.mjs';
import { answerWindow } from './ja-key.js';
import { measure } from './analytics.js';
import { signIns } from './join.js';
import { visitor } from './site.js';

const look = 'abs:answer-look', saved = 'abs:answer-round';
const count = name => {
    COUNTED.add(name);
    countOnce(name, dayNumber(), measure);
};
let used = false;
function freeLook() {
    try { return !used && !localStorage.getItem(look); } catch { return !used; }
}

function remember({ questions, typed, picks }) {
    // Only this tab, only the player's answers. No best guesses, scores to award or destinations from the URL.
    try {
        sessionStorage.setItem(saved, JSON.stringify({ questions, typed, picks: picks.map(p => p && { name: p.name, points: p.points }),
            unlimited: location.pathname.endsWith('/unlimited') }));
    } catch { /* The game remains playable without storage. */ }
}

function previous() {
    try {
        const game = JSON.parse(sessionStorage.getItem(saved));
        if ([game?.questions, game?.typed, game?.picks].every(a => Array.isArray(a) && a.length === 7)) return game;
    } catch { /* No round to reopen. */ }
}

function offer(free, left, day) {
    const line = free ? words['That was your free look. With VIP you see them after every round.']
        : words['The other {n} are for VIP.'].replace('{n}', left);
    return `<div class="ja-key-offer${free ? '' : ' stays'}"><p>${line}</p>
        ${day ? `<p>${words['Today’s answers come out at midnight, free.']}</p>` : ''}
        <a class="btn btn-gold" data-get href="/ja/vip?plan=month&back=answers">
            <img src="/images/ui/vip-sign-small.webp" width="32" height="28" alt=""><span>VIP</span>
        </a></div>`;
}

export async function showRound(button, rules, current, stillHere) {
    const user = await visitor;
    if (!stillHere() || !button.isConnected || document.querySelector('dialog[open]')) return;
    const game = current || (user?.vip && previous());
    if (!game) return;
    const rows = answerRows(game.questions, game, rules, best);
    if (rows.length < 4) { button.hidden = true; return; }
    const free = !user?.vip && freeLook();
    const footer = user?.vip ? '' : offer(free, rows.length - 1, game.kind === 'day' && game.day === dayNumber());
    const dialog = answerWindow(words['This round’s answers'], rows, footer, !user?.vip && !free);
    dialog.addEventListener('close', () => (button.hidden ? document.querySelector('[data-play]') : button)?.focus({ preventScroll: true }), { once: true });
    if (!current) {
        history.replaceState(null, '', location.pathname + location.search);
        try { sessionStorage.removeItem(saved); } catch { /* optional */ }
    }
    if (user?.vip) return;
    if (free) {
        used = true;
        try { localStorage.setItem(look, '1'); } catch { /* one look on this page */ }
    }
    button.lastElementChild.hidden = true;
    count(free ? 'ja_ans_free' : 'ja_ans_lock');
    const link = dialog.querySelector('[data-get]');
    link.addEventListener('click', () => { remember(game); count('ja_vip_tap'); });
    // A tap on a closed answer goes the same way as the button.
    dialog.addEventListener('click', event => { if (event.target.closest('.ja-locked') && link.isConnected) link.click(); });
    // The 30-day price is independent of the sales tier. Never quote a guessed Forever price.
    const { vipMonth, closed } = await signIns();
    if (!dialog.open) return;
    if (closed) link.replaceWith(words['VIP opens again at {time}.'].replace('{time}', words['9:00 in Japan']));
    else if (vipMonth) link.querySelector('span').textContent = words['30 days'] + ' ' + words['Get VIP for {price}'].replace('{price}', vipMonth);
}
