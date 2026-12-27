import { escapeHtml } from './site.js';

export function ordinal(n) {
    const teens = n % 100 >= 11 && n % 100 <= 13;
    return n + (!teens && ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
}

export async function weekPlace(xp, signal) {
    const headers = { Accept: 'application/json' };
    if (window.ABS_TOKEN) headers.Authorization = `Bearer ${window.ABS_TOKEN}`;
    const response = await fetch('/api/community?action=week' + (xp ? `&xp=${xp}` : ''), { headers, signal, cache: 'no-store' });
    if (!response.ok) return null;
    const body = await response.json();
    const place = body.success && body.data;
    if (!place?.week?.began || !Number.isSafeInteger(place.place) || place.place < 1 || !Array.isArray(place.rows)) return null;
    if (place.rows.length > 3 || !place.rows.every((row) => Number.isSafeInteger(row?.rank) && Number.isFinite(row.rankedXp))) return null;
    return place.rows.some((row) => row.you && row.rank === place.place) ? place : null;
}


// Only server-issued profile paths are links. Guests, deleted accounts and
// anonymous posts retain their labels without an inferred account identity.
export function playerLink(url, label, avatar = '') {
    const name = `<b>${escapeHtml(label || 'Player')}</b>`;
    return typeof url === 'string' && /^\/profile\/[^/?#]+$/.test(url)
        ? `<a class="player-link" href="${escapeHtml(url)}">${avatar}${name}</a>`
        : `${avatar}${name}`;
}
