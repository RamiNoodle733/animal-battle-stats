import { PRIZE } from '../lib/prize.mjs';
import { WIN_KEEP } from '../lib/win-keep.mjs';

export function setPicture(row) {
    if (!WIN_KEEP || row?.isAnonymous) return '';
    const title = row?.set === 'big-cats' ? 'All eight big cats' : row?.set === 'bears' ? 'All five bears' : '';
    return title ? `<img class="set-mark" width="18" height="18" src="/images/ui/set-${row.set}.webp" alt="${title}" title="${title}" style="display:inline-block;vertical-align:middle;width:18px;height:18px;box-sizing:border-box;flex:none;object-fit:contain;border:1px solid #edbb50;background:#191816;border-radius:50%">` : '';
}

export function rankedName(row, html) {
    const mark = setPicture(row);
    if (mark) html = '<span class="week-name">' + html + ' ' + mark + '</span>';
    if (row.wonLastWeek) html = '<span class="week-name">' + html + ' <img class="week-gold" width="18" height="18" src="' + PRIZE['medal-1'].small + '" alt="Won last week" title="Won last week" loading="lazy"></span>';
    if (row.vip && import.meta.env?.PUBLIC_ABS_VIP === 'on' && Number.isInteger(row.vipNumber)) {
        return '<span class="prize-name">' + html + ' <span class="prize-number">VIP #' + row.vipNumber + '</span></span>';
    }
    return html;
}

export async function weekPlace(xp, signal, home = false) {
    const headers = { 'X-Clock': String(new Date().getTimezoneOffset()), Accept: 'application/json' };
    if (window.ABS_TOKEN) headers.Authorization = `Bearer ${window.ABS_TOKEN}`;
    const response = await fetch('/api/community?action=week' + (home ? '&home=1' : '') + (xp ? `&xp=${xp}` : ''), { headers, signal, cache: 'no-store' });
    if (!response.ok) return null;
    const body = await response.json();
    const place = body.success && body.data;
    if (!place?.week?.began || !Array.isArray(place.rows)) return null;
    if (place.rows.length > 3 || !place.rows.every((row) => Number.isSafeInteger(row?.rank) && Number.isFinite(row.rankedXp))) return null;
    if (home && place.place === null && place.xp === 0) {
        return place.rows.length === Math.min(3, place.players) && place.rows.every((row, i) =>
            row.rank === i + 1 && row.rankedXp > 0 && typeof row.username === 'string') ? place : null;
    }
    if (!Number.isSafeInteger(place.place) || place.place < 1) return null;
    return place.rows.some((row) => row.you && row.rank === place.place) ? place : null;
}

export function vipNumber(number) {
    const badge = document.createElement('span');
    badge.className = 'prize-number';
    badge.textContent = 'VIP #' + number;
    return badge;
}

// Inside a larger link (for example the whole weekly row), use the same name without another anchor.
export function playerName(label, row) {
    const name = document.createElement('b');
    name.textContent = label || 'Player';
    const mark = setPicture(row);
    if (mark) name.insertAdjacentHTML('beforeend', ' ' + mark);
    if (row && row.vip && import.meta.env?.PUBLIC_ABS_VIP === 'on' && Number.isInteger(row.vipNumber)) {
        name.classList.add('prize-name');
        name.append(' ', vipNumber(row.vipNumber));
    }
    return name;
}

// Only server-issued profile paths are links. Guests, deleted accounts and
// anonymous posts retain their labels without an inferred account identity.
export function playerLink(url, label, avatar = '') {
    const name = playerName(label);
    if (typeof url !== 'string' || !/^\/profile\/[^/?#]+$/.test(url)) return avatar + name.outerHTML;
    const link = document.createElement('a');
    link.className = 'player-link';
    link.setAttribute('href', url);
    if (avatar) link.innerHTML = avatar;
    link.append(name);
    return link.outerHTML;
}
