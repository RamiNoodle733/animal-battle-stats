import { savedGame, dayStart } from '../lib/extreme-diff-day.mjs';
import { say, tongue } from '../lib/tongue.mjs';
import { authApi, toast } from './site.js';

const recent = new Map();
export function savePast(day, picks, score) {
    recent.set(day, Math.max(recent.get(day) || 0, score));
    const bits = crypto.getRandomValues(new Uint32Array(2));
    const attempt = 1 + (bits[0] & 0xfffff) * 2 ** 32 + bits[1];
    return authApi('vip&calendar=1', { method: 'POST', body: { day, picks, attempt } });
}

// Only entered by a tap under a result, or an explicit return from checkout.
export async function pastDays(root, today, play, requested = null) {
    const response = await authApi('vip&calendar=1');
    if (!response.ok) {
        if (response.status !== 403) return toast(say('Could not load past days. Try again.'));
        location.assign('/vip?back=' + encodeURIComponent('/extreme-diff#past' + (requested ?? '')));
        return;
    }
    async function open(day) {
        const check = await authApi('vip&calendar=1', { method: 'POST', body: { day, start: true } });
        if (!check.ok) return toast(say('Could not open that day. Try again.'));
        play(day);
    }
    if (requested !== null && requested >= 0 && requested < today) return open(requested);
    const played = new Map(response.body.data.days);
    const previous = response.body.data.replays;
    const sheet = root.querySelector('[data-calendar]');
    const list = sheet.querySelector('ol');
    list.replaceChildren();
    for (let day = today - 1; day >= 0; day--) {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        const date = new Date(dayStart(day)).toLocaleDateString(tongue(), { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
        const best = Math.max(recent.get(day) ?? -1, previous[day] ?? -1);
        const score = played.get(day) ?? savedGame(day)?.score ?? (best < 0 ? null : best);
        button.textContent = date + (Number.isFinite(score) ? ' · ' + score : '');
        button.addEventListener('click', () => { sheet.close(); open(day); });
        item.append(button);
        list.append(item);
    }
    sheet.showModal();
}
