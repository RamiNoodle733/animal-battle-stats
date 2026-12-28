import { ACCOUNT, TRIAL_DAYS } from '../../../lib/allowance.mjs';
import { DAY } from '../../../lib/game-day.mjs';
import { say, tongue } from '../lib/tongue.mjs';
import { measure } from './analytics.js';
import { authApi } from './site.js';

function words(ends, now, left) {
    if (now >= ends) {
        const line = say('Your {days} days are over. The daily round and {n} extra rounds a day stay free.', { days: TRIAL_DAYS, n: ACCOUNT });
        return left < ACCOUNT ? line + ' ' + say('{n} left today.', { n: left }) : line;
    }
    const end = new Date(ends);
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (tomorrow.toDateString() === end.toDateString())
        return say('Last day without a limit. From tomorrow the daily round and {n} extra rounds a day stay free.', { n: ACCOUNT });
    const time = end.toLocaleTimeString(tongue(), { hour: 'numeric', minute: '2-digit' });
    return say('Last day without a limit. From {time} the daily round and {n} extra rounds a day stay free.', { time, n: ACCOUNT });
}

let asking;
async function price() {
    const { ok, body } = await authApi('vip');
    const offers = ok && body.data?.offers;
    const value = Array.isArray(offers) && offers.find(offer => offer?.plan === 'forever')?.price;
    return typeof value === 'string' && value.trim();
}

// The count normally sits inside a button. Its replacement needs a separate
// tap target beside that button, inside the same result controls.
export function showTrial(again, id, { ends, now, left }, received, back, dismiss, refresh) {
    const key = 'abs:trial:' + id;
    try { if (localStorage.getItem(key)) return dismiss(); } catch { /* Storage is optional. */ }
    const at = now + (performance.now() - received);
    if (at >= ends + 2 * DAY) return dismiss();
    // A long round may cross the cutoff. Only a fresh allowance can give
    // the new day's count. Never report the previous day's balance as zero.
    if (Math.floor(now / DAY) !== Math.floor(at / DAY)) {
        refresh();
        return;
    }

    const line = document.createElement('p');
    line.dataset.trialEnd = '';
    line.style.cssText = 'margin:4px 0;font:600 .9rem/1.4 var(--font-body);overflow-wrap:anywhere;text-align:center';
    const link = document.createElement('a');
    link.style.cssText = 'color:var(--gold-2);text-decoration:underline';
    link.href = '/vip?plan=forever&back=' + encodeURIComponent(back);
    link.textContent = say('No limit forever');
    link.addEventListener('click', () => {
        try { localStorage.setItem(key, '1'); } catch { /* Still dismiss for this page. */ }
        measure('trial_tap');
        setTimeout(dismiss, 0);
    });
    line.append(words(ends, at, left) + ' ', link);
    again.after(line);
    const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        measure('trial_seen');
    });
    observer.observe(line);
    (asking ||= price().finally(() => { asking = null; })).then(value => {
        if (value) link.textContent = say('No limit forever for {price}', { price: value });
    });
    // Recheck at the next game day, or local midnight if "tomorrow" changes first.
    const midnight = new Date(at);
    midnight.setHours(24, 0, 0, 0);
    const next = at < ends ? Math.min(ends, +midnight) : ends + (at < ends + DAY ? DAY : 2 * DAY);
    const timer = setTimeout(next === ends + 2 * DAY ? dismiss : refresh, Math.ceil(next - at));
    const tapped = event => { if (event.key === key && event.newValue) dismiss(); };
    window.addEventListener('storage', tapped);
    return () => {
        window.removeEventListener('storage', tapped);
        clearTimeout(timer);
        observer.disconnect();
        line.remove();
    };
}
