import { DARE, FRIENDS, GIFT } from '../../../lib/allowance.mjs';
import { dayNumber } from '../lib/extreme-diff-day.mjs';
import { say } from '../lib/tongue.mjs';
import { measure } from './analytics.js';
import { authApi } from './site.js';

const sent = new Set();
export function countDare(event, today) {
    const key = 'abs:' + event;
    if (sent.has(event)) return;
    sent.add(event);
    try {
        if (localStorage.getItem(key) === String(today)) return;
        localStorage.setItem(key, today);
    } catch { /* Once on this page. */ }
    measure(event);
}

export async function offerDare(here, card, today) {
    const closed = () => here.closed || here.expired || today !== dayNumber();
    if (!DARE || here.guest || !here.challenge || here.friends >= FRIENDS || closed()) return;
    const challenge = here.challenge();
    if (!challenge) return;
    const { match, photo, score, words, link } = challenge;
    const result = await authApi('dare', { method: 'POST', body: { invite: true, ...match } });
    const code = result.body.data?.code;
    if (!result.ok || !code || closed()) return;
    link.searchParams.set('f', code);
    const row = card.querySelector('[data-dare-row]');
    const button = row.querySelector('button');
    const title = row.querySelector('strong');
    const detail = row.querySelector('small');
    const field = row.querySelector('input');
    row.querySelector('img').src = photo;
    title.textContent = say('Dare a friend to beat your {score}', { score });
    detail.textContent = say('When they finish it, you get {n} more rounds.', { n: GIFT });
    button.textContent = say('Send it');
    button.hidden = button.disabled = row.hidden = false;
    const seen = new IntersectionObserver(entries => {
        if (document.hidden || !entries.some(entry => entry.intersectionRatio >= .5)) return;
        countDare('dare_seen', today);
        seen.disconnect();
    }, { threshold: .5 });
    seen.observe(row);
    let timer;
    button.onclick = async () => {
        button.disabled = true;
        let shared = false;
        try {
            if (navigator.share) {
                try {
                    await navigator.share({ text: words, url: link.href });
                    shared = true;
                } catch (error) { if (error.name === 'AbortError') return; }
            }
            if (!shared) {
                try { await navigator.clipboard.writeText(link.href); }
                catch {
                    field.value = link.href;
                    field.hidden = false;
                    field.setAttribute('aria-label', say('Copy link'));
                    field.select();
                    if (!document.execCommand?.('copy')) {
                        detail.textContent = say('Copy link');
                        return;
                    }
                }
            }
            if (closed()) return;
            countDare('dare_send', today);
            title.textContent = say('Waiting for your friend');
            detail.textContent = [shared ? '' : say('Link copied.'), say('When they finish it, you get {n} more rounds.', { n: GIFT })].filter(Boolean).join(' ');
            field.hidden = true; // the button stays: more friends, more chances
            clearInterval(timer);
            // The game's visibility and pageshow handlers already refresh on return.
            const until = Date.now() + 600000;
            timer = setInterval(() => {
                if (closed() || Date.now() > until) return clearInterval(timer);
                if (!document.hidden) here.refresh();
            }, 20000);
        } finally { button.disabled = false; }
    };
    here.won = ({ score, day, friends }) => {
        if (closed() || day !== today) return;
        const line = document.createElement('p');
        line.dataset.dareWon = '';
        line.setAttribute('role', 'status');
        line.textContent = say('Your friend got {score}. You have {n} more rounds.', { score, n: GIFT }).replace('. ', '.\n'); // a line each
        card.parentElement.querySelector('[data-again]').before(line);
        authApi('dare', { method: 'POST', body: { seen: true, day, friends } });
    };
    here.stopDare = () => {
        clearInterval(timer);
        seen.disconnect();
        row.hidden = field.hidden = true;
        field.value = '';
        button.onclick = null;
    };
}
