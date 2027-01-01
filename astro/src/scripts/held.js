import { HELD, TAKE } from '../lib/held.mjs';
import { COUNTED, ONCE } from '../lib/counted.mjs';
import { say } from '../lib/tongue.mjs';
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

// "Take the Ostrich from rhino_szn." The name is a piece of its own, so a long one is cut short instead of pushing things away.
export function takeFrom(animal, name) {
    const [before, after] = say('Take the {animal} from {name}.', { animal, name: '\n' }).split('\n');
    const who = document.createElement('bdi');
    who.textContent = name;
    return [before, who, after];
}
// What stands over the limit when somebody came to take an animal (take-it.js, round-wall.js).
export const aimWords = ({ animal, from }) => from ? takeFrom(animal.n, from) : [say('Nobody holds the {animal} yet.', { animal: animal.n })];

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

// Whoever holds an animal dares a friend to take it. No player's name goes along. Answers how it went out ('native', 'copy'),
// 'stopped' when they closed the share sheet, or nothing, and then the words have to be copied by hand.
export async function dare({ slug, animal, hp }) {
    const text = say('i hold the {animal} on animal battle stats with {n} HP left. take it from me', { animal, n: hp });
    const url = 'https://animalbattlestats.com/take/' + slug;
    const words = text + '\n' + url;
    const sent = how => {
        countHeld('take_dare');
        measure('share', { method: how, content_type: 'take_dare' });
        return { how, words };
    };
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try {
            await navigator.share({ text, url });
            return sent('native');
        } catch (error) { if (error?.name === 'AbortError') return { how: 'stopped', words }; }
    }
    try {
        await navigator.clipboard.writeText(words);
        return sent('copy');
    } catch { return { words }; }
}

// The plaque an animal stands on. Until the answer is here, and without one, it claims nothing.
export async function plate(box) {
    const play = box.querySelector('[data-held-play]');
    if (!box.isConnected || !play) return;
    let mine;
    play.addEventListener('click', async event => {
        if (!mine) return countHeld('held_tap');
        event.preventDefault();
        const { how, words } = await dare(mine);
        // Said on top of the page, so nothing on it moves.
        if (how === 'copy') (await import('./site.js')).toast(say('Copied. Paste it to a friend.'));
        else if (!how) prompt(say('Copy it below.'), words);
    });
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
        if (row.you && TAKE) {
            // Short enough for both to stand on the metal of a narrow phone.
            who.replaceChildren('Yours ', left);
            take.firstChild.data = 'Dare a friend ';
            mine = { slug: box.dataset.heldPlate, animal: box.dataset.name, hp: row.hp };
            play.setAttribute('role', 'button');
            play.addEventListener('keydown', event => {
                if (event.key !== ' ') return;
                event.preventDefault();
                play.click();
            });
        } else if (row.you) take.textContent = 'Yours';
        play.title = (row.you ? 'Yours' : 'Held by ' + row.username) + ' in ' + monthName(data.month) + ', won with ' + row.hp + ' HP left. '
            + (row.you ? 'Whoever wins just as close takes it.' : 'Win just as close and take it.');
    }
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        if (!entry.isIntersecting) return;
        observer.disconnect();
        countHeld(row ? 'held_seen' : 'held_free_seen');
    });
    observer.observe(box);
}
