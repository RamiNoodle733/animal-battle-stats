import { HELD } from '../lib/held.mjs';
import { COUNTED, ONCE } from '../lib/counted.mjs';
import { measure } from './analytics.js';

export function countHeld(name) {
    if (!HELD) return;
    COUNTED.add(name);
    ONCE.add(name);
    measure(name);
}

export async function held(params, signal) {
    if (!HELD) return null;
    const headers = { 'X-Clock': String(new Date().getTimezoneOffset()), Accept: 'application/json' };
    if (window.ABS_TOKEN) headers.Authorization = 'Bearer ' + window.ABS_TOKEN;
    const response = await fetch('/api/community?' + new URLSearchParams({ action: 'held', ...params }),
        { headers, signal, cache: 'no-store', credentials: 'same-origin' });
    if (!response.ok) return null;
    const body = await response.json();
    return body.success ? body.data : null;
}

export function monthName(month) {
    return new Date(month + '-01T00:00:00Z').toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
}

export function pictures(row, animals) {
    const strip = document.createElement('span');
    strip.className = 'held-photos';
    for (const slug of row.animals.slice(0, 5)) {
        const animal = animals.get(slug);
        if (!animal) continue;
        const img = document.createElement('img');
        img.width = img.height = 36;
        img.alt = img.title = animal.n;
        img.src = animal.i;
        img.loading = 'lazy';
        strip.append(img);
    }
    return strip;
}

// The plaque an animal stands on. Until the answer is here, and without one, it claims nothing.
export async function plate(box) {
    const play = box.querySelector('[data-held-play]');
    if (!box.isConnected || !play) return;
    play.addEventListener('click', () => countHeld('held_tap'));
    const data = await held({ animal: box.dataset.heldPlate });
    if (!box.isConnected || !data || !Object.hasOwn(data, 'holder')) return;
    const [who, take] = play.children;
    const row = data.holder;
    if (row === null) {
        who.textContent = 'Nobody holds it yet';
        play.title = 'Win with it at 15 HP or less and it carries your name.';
    } else {
        if (!row.username || !(row.hp >= 1 && row.hp <= 15)) return;
        const name = document.createElement('b');
        name.textContent = row.username;
        if (import.meta.env.PUBLIC_ABS_VIP === 'on' && row.vip && Number.isInteger(row.vipNumber)) name.className = 'prize-name';
        const left = document.createElement('span');
        left.textContent = '· ' + row.hp + ' HP';
        who.replaceChildren('Held by ', name, ' ', left);
        if (row.you) take.textContent = 'Yours';
        play.title = (row.you ? 'Yours' : 'Held by ' + row.username) + ' in ' + monthName(data.month) + ', won with ' + row.hp + ' HP left. '
            + (row.you ? 'Whoever wins just as close takes it.' : 'Win just as close and take it.');
    }
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        countHeld(row ? 'held_seen' : 'held_free_seen');
    });
    observer.observe(box);
}
