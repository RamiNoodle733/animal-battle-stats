// Community world stats: who is online, the all-time site numbers, the visitor
// globe, activity over time, places (with a per-place breakdown), top pages and
// actions, and for the site owner: who is on which page now, every event in
// words, and the tracking settings.
// Data: /api/community?action=stats|presence|globe|globe-point, and for the
// owner admin-overview|admin-analytics|admin-settings.
import { escapeHtml, toast } from './site.js';
import { mountGlobe } from './world.js';
import { playerLink, rankedName } from './player-link.js';
import { SPEAKS_FOR } from '../../../data/quiet-guests.mjs';

const DAY = 24 * 60 * 60 * 1000;
const fmt = (value) => Number(value || 0).toLocaleString('en-US');
const compact = (value) => Number(value || 0).toLocaleString('en-US', { notation: value >= 100000 ? 'compact' : 'standard', maximumFractionDigits: 1 });
const PAGE_NAMES = { '/': 'Home', '/compare': 'Versus', '/vote': 'Vote', '/rankings': 'Rankings', '/tier-list': 'Tier list', '/tournament': 'Tournament', '/community': 'Community', '/profile': 'Profile', '/rewards': 'Rewards', '/roblox': 'Roblox game', '/stats': 'Animals', '/extreme-diff': 'Extreme Diff', '/mystery-fighter': 'Mystery Fighter', '/rare-spawn': document.querySelector('[data-hub]')?.dataset.rareTitle || 'Rare Spawn', '/animal-bracket': 'Animal Bracket', '/animals-i-could-beat-in-a-fight': 'Animals I could beat', '/collection': 'Animal cards', '/games': 'Games', '/shows': 'Shows', '/about': 'About', '/login': 'Logging in', '/signup': 'Signing up' };
const EVENT_NAMES = { profile_update: 'Changed player name', site_visit: 'Page view', site_leave: 'Left the site', login: 'Logged in', signup: 'Signed up', logout: 'Logged out', vote: 'Voted', vote_changed: 'Changed a vote', vote_removed: 'Removed a vote', fight: 'Ran a fight', comment: 'Commented', comment_reply: 'Replied', comment_deleted: 'Deleted a comment', comment_upvote: 'Upvoted a comment', comment_downvote: 'Downvoted a comment', chat_message: 'Posted in the arena', chat_reply: 'Replied in the arena', tournament_complete: 'Finished a tournament', tournament_quit: 'Quit a tournament', prestige: 'Prestiged', level_up: 'Leveled up' };

let regionNames = null;
try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { regionNames = null; }

function countryName(code) {
    const raw = String(code || '').trim();
    if (!/^[A-Z]{2}$/.test(raw)) return raw || 'Unknown';
    try { return regionNames?.of(raw) || raw; } catch { return raw; }
}

function ago(value) {
    const seconds = Math.max(1, Math.round((Date.now() - new Date(value).getTime()) / 1000));
    const steps = [[31536000, 'y'], [2592000, 'mo'], [86400, 'd'], [3600, 'h'], [60, 'm']];
    for (const [size, label] of steps) if (seconds >= size) return `${Math.floor(seconds / size)}${label} ago`;
    return 'just now';
}

function day(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

function pageName(path) {
    if (!path) return '';
    if (PAGE_NAMES[path]) return PAGE_NAMES[path];
    if (path.startsWith('/stats/')) return 'Animal page';
    if (path.startsWith('/compare/')) return 'Matchup';
    if (path.startsWith('/profile/')) return 'Profile';
    if (path.startsWith('/community/')) return 'Community';
    return path;
}

function headers() {
    const result = { 'X-Clock': String(new Date().getTimezoneOffset()), Accept: 'application/json' };
    if (window.ABS_TOKEN) result.Authorization = `Bearer ${window.ABS_TOKEN}`;
    return result;
}

async function getJson(url) {
    const response = await fetch(url, { credentials: 'same-origin', headers: headers() });
    if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw Object.assign(new Error(body?.error || `Request failed (${response.status})`), { status: response.status });
    }
    return response.json();
}

// A list of rows with a bar behind each, scaled to the biggest.
function bars(rows, { empty = 'Nothing yet.' } = {}) {
    if (!rows.length) return `<li class="muted small">${empty}</li>`;
    const max = Math.max(1, ...rows.map((row) => row.value));
    return rows.map((row) => `<li><i style="width:${Math.max(2, Math.round((row.value / max) * 100))}%"></i><span>${row.label}</span><b>${compact(row.value)}${row.note ? ` <small>${row.note}</small>` : ''}</b></li>`).join('');
}

// These rows are never weighted like the separate tally counter.
function guestSample(full = false) {
    const labels = { '/ja/rare-spawn': 'daily', '/ja/rare-spawn/unlimited': 'unlimited' };
    const groups = new Map();
    for (const [path, rate] of Object.entries(SPEAKS_FOR)) {
        if (rate <= 1) continue;
        if (!groups.has(rate)) groups.set(rate, []);
        groups.get(rate).push(path);
    }
    return [...groups].map(([rate, pages]) => {
        const modes = pages.map(path => labels[path]);
        const game = PAGE_NAMES['/rare-spawn'];
        const where = modes.every(Boolean) ? `${game} (JP)${!full && modes.length === 2 ? '' : ' ' + modes.join(' and ')}` : pages.join(', ');
        return full ? `${where}. Visits and online status include about 1 in ${rate} guest browsers.` : `${where} · ~1 in ${rate} guests.`;
    }).join(' ');
}

export function mountStats(root, { person }) {
    if (root.dataset.mounted) return root.statsApi;
    root.dataset.mounted = '1';
    const $ = (selector) => root.querySelector(selector);
    const $$ = (selector) => [...root.querySelectorAll(selector)];
    const set = (selector, value) => { for (const node of $$(selector)) node.textContent = value; };
    // The owner's extras show once sign-in has loaded (it can land after this view).
    const ownerKey = () => window.ABS_USER?.owner === true && (window.ABS_USER.id || window.ABS_USER);
    let sessionOwner = ownerKey();
    const isOwner = () => Boolean(sessionOwner && sessionOwner === ownerKey());
    let ownerEpoch = 0, liveRequest = 0, settingsRequest = 0, settingsEdit = 0;
    function showSample(view, relevant = true) {
        const note = $(`[data-ev-sample="${view}"]`);
        const visible = relevant && isOwner();
        const sample = visible && guestSample();
        const limit = visible && view === 'live' ? 'Up to 60 shown. Japanese pages check in at most once per load.' : '';
        note.hidden = !sample && !limit;
        note.textContent = '';
        if (limit) note.append(limit + ' ');
        if (!sample) return;
        const brief = document.createElement('span');
        brief.setAttribute('aria-hidden', 'true');
        brief.textContent = `${sample} Sign-ups aren’t sampled.`;
        const full = document.createElement('span');
        full.className = 'visually-hidden';
        full.textContent = `${guestSample(true)} Sign-ups here aren’t sampled.`;
        note.append(brief, full);
    }
    let globe = null;
    let points = [];
    let range = '30d';
    let showing = 'activity';

    const world = mountGlobe($('[data-globe]'), { onSelect: (point) => openPlace(point.key) });

    // ------------------------------------------------------------ panels (phones show one at a time)
    $$('[data-stats-tab]').forEach((tab) => tab.addEventListener('click', () => {
        root.dataset.statsShow = tab.dataset.statsTab;
        $$('[data-stats-tab]').forEach((other) => other.setAttribute('aria-selected', String(other === tab)));
    }));
    function showIntel(name, open = true) {
        showing = name;
        root.dataset.intel = name;
        $$('[data-ip-tab]').forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.ipTab === name)));
        $$('[data-ip]').forEach((pane) => { pane.hidden = pane.dataset.ip !== name; });
        if (name === 'events' && open) openOwnerTools();
    }
    $$('[data-ip-tab]').forEach((tab) => tab.addEventListener('click', () => showIntel(tab.dataset.ipTab)));
    $('[data-ev-layout]').addEventListener('click', (event) => {
        const overview = root.dataset.overview !== 'true';
        root.dataset.overview = String(overview);
        event.currentTarget.setAttribute('aria-pressed', String(overview));
        event.currentTarget.textContent = overview ? 'Focus on events' : 'Show overview';
    });
    const revealOwner = (navigate = false) => {
        if (!isOwner()) return;
        $('[data-owner-only]').hidden = false;
        const target = /^#(events|live)(?:\/([^/]+)(?:\/([a-f0-9]{24}|open))?)?$/.exec(location.hash);
        if (!target || root.hidden || (showing === 'events' && navigate !== true)) return;
        $('[data-stats-tab="intel"]').click();
        ownerView = target[1] === 'live' ? 'live' : 'stream';
        if (navigate && location.hash === '#events' && restoreList()) return;
        if (target[2]) {
            showIntel('events', false);
            let player;
            try { player = decodeURIComponent(target[2]); } catch { return; }
            follow({ player, id: target[3] });
        } else {
            if (navigate === true && target[1] === 'events') clearFilters();
            showIntel('events');
        }
    };
    queueMicrotask(revealOwner);
    function changeOwner(next) {
        const previous = sessionOwner;
        sessionOwner = next;
        if (!previous || previous === next) return next && revealOwner();
        // A tab can outlive the owner's session. Discard rows and ignore late responses.
        ++ownerEpoch;
        ++liveRequest;
        ++settingsRequest;
        ++settingsEdit;
        for (const field of ['online-n', 'online', 'today', 'pages', 'refs', 'players', 'ignored', 'roblox', 'profile-result']) {
            $(`[data-ev-${field}]`).replaceChildren();
        }
        $('[data-old-events]').replaceChildren();
        $('[data-ev-ignore]').reset();
        $('[data-ev-profile-defaults]').disabled = false;
        $('[data-ev-refresh]').disabled = false;
        $('[data-ev-more]').disabled = false;
        $('[data-ev-order]').hidden = true;
        returnView = null;
        clearFilters();
        loadingEvents = false;
        eventTotal = null;
        savedExclusions.clear();
        $('[data-ev-visitor]').hidden = true;
        $('[data-ev-options-status]').textContent = '';
        for (const name of ['country', 'region', 'city', 'account']) filters.elements[name].options.length = 1;
        filters.elements.eventType.options.length = initialTypeCount;
        ++eventRequest;
        ++optionsRequest;
        clearTimeout(filterTimer);
        clearInterval(liveTimer);
        discardEvents();
        ownerPreferencesLoaded = false;
        showSample('live', false);
        showSample('stream', false);
        $('[data-place-events]')?.closest('section')?.remove();
        $('[data-owner-only]').hidden = true;
        if (showing === 'events') showIntel('activity');
        if (next) revealOwner();
    }
    document.addEventListener('abs:user', () => changeOwner(ownerKey()));
    document.addEventListener('abs:guest', () => changeOwner(false));

    // ------------------------------------------------------------ live: presence + all-time numbers
    async function loadPresence() {
        try {
            const body = await getJson('/api/community?action=presence');
            const count = Number(body.count) || 0;
            const guests = Number(body.guests) || 0;
            set('[data-st-online]', fmt(count));
            set('[data-st-online-split]', `${fmt(count - guests)} player${count - guests === 1 ? '' : 's'} · ${fmt(guests)} guest${guests === 1 ? '' : 's'}`);
            const rows = await Promise.all((body.data || []).slice(0, 30).map(async (user) => `<li>${rankedName(user, playerLink(user.profileUrl, user.username, (await person(user, 'table')).avatar))}<small>${escapeHtml(pageName(user.page))}</small></li>`));
            $('[data-st-online-list]').innerHTML = rows.join('') || '<li class="muted small">No players signed in right now.</li>';
            $('[data-st-updated]').textContent = `Updated ${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
        } catch {
            $('[data-st-updated]').textContent = 'Live count unavailable';
        }
    }

    async function loadNumbers() {
        try {
            const { data } = await getJson('/api/community?action=stats');
            for (const node of $$('[data-ss]')) node.textContent = compact(data?.[node.dataset.ss]);
        } catch { /* the tiles keep their dashes */ }
    }

    // ------------------------------------------------------------ globe data
    async function loadGlobe() {
        try {
            const body = await getJson(`/api/community?action=globe&range=${range}`);
            globe = body.data;
        } catch {
            $('[data-chart]').innerHTML = '<p class="muted small">Activity is unavailable right now.</p>';
            return;
        }
        points = (globe.points || []).filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng));
        const countries = new Map();
        for (const point of points) {
            const key = point.country || 'Unknown';
            const entry = countries.get(key) || { key, name: countryName(key), events: 0, visitors: 0, places: 0 };
            entry.events += point.totalEvents || 0;
            entry.visitors += point.uniqueVisitors || 0;
            entry.places += 1;
            countries.set(key, entry);
        }
        const ranked = [...countries.values()].sort((a, b) => b.events - a.events);
        // Face the busiest country (event-weighted circular mean of its longitudes).
        let lead = null;
        if (ranked[0]) {
            let sx = 0;
            let sy = 0;
            for (const point of points) {
                if ((point.country || 'Unknown') !== ranked[0].key) continue;
                sx += Math.cos(point.lng * Math.PI / 180) * (point.totalEvents || 1);
                sy += Math.sin(point.lng * Math.PI / 180) * (point.totalEvents || 1);
            }
            if (sx || sy) lead = Math.atan2(sy, sx) * 180 / Math.PI;
        }
        world.setPoints(points, lead);

        const summary = globe.summary || {};
        set('[data-sg="uniqueVisitors"]', compact(summary.uniqueVisitors));
        set('[data-sg="totalVisits"]', compact(summary.totalVisits));
        set('[data-sg="pageViews"]', compact(summary.pageViews));
        set('[data-sg="totalEvents"]', compact(summary.totalEvents));
        set('[data-sg="places"]', compact(points.length));
        set('[data-sg="countries"]', compact(countries.size));
        const windows = globe.windows || {};
        set('[data-sw="last24h"]', compact(windows.last24h));
        set('[data-sw="last7d"]', compact(windows.last7d));
        set('[data-sw="last30d"]', compact(windows.last30d));
        // Pace: today against the average day this week.
        const pace = windows.last7d ? (windows.last24h * 7) / windows.last7d : 0;
        set('[data-sw="pace"]', windows.last7d ? `${pace.toFixed(2)}x` : '–');
        const paceBox = $('[data-sw-pace-box]');
        paceBox.classList.toggle('up', pace >= 1.05);
        paceBox.classList.toggle('down', pace > 0 && pace < 0.95);

        paintChart(globe.trend || []);
        const top = points[0];
        set('[data-in="place"]', top ? top.label : '–');
        set('[data-in="place-n"]', top ? `${fmt(top.totalEvents)} events` : '');
        set('[data-in="country"]', ranked[0] ? ranked[0].name : '–');
        set('[data-in="country-n"]', ranked[0] ? `${fmt(ranked[0].events)} events · ${fmt(ranked[0].places)} places` : '');
        const busiest = (globe.pages || [])[0];
        set('[data-in="page"]', busiest ? busiest.key : '–');
        set('[data-in="page-n"]', busiest ? `${fmt(busiest.count)} events` : '');

        $('[data-top-pages]').innerHTML = bars((globe.pages || []).map((row) => ({ label: escapeHtml(row.key), value: row.count })));
        $('[data-top-actions]').innerHTML = bars((globe.actions || []).slice(0, 10).map((row) => ({ label: escapeHtml(row.key), value: row.count })));
        $('[data-top-countries]').innerHTML = bars(ranked.slice(0, 10).map((row) => ({ label: `<span class="cc">${escapeHtml(row.key)}</span>${escapeHtml(row.name)}`, value: row.events, note: `${fmt(row.visitors)} visitors` })), { empty: 'No places yet.' });
        paintPlaces();
    }

    // Days with no events still get a (zero) bar, so the range reads as a calendar.
    function filledTrend(trend) {
        if (!trend.length) return [];
        const byDay = new Map(trend.map((row) => [row.day, row]));
        const end = new Date();
        const endKey = end.toISOString().slice(0, 10);
        const days = range === 'all' ? Math.round((Date.parse(`${endKey}T00:00:00Z`) - Date.parse(`${trend[0].day}T00:00:00Z`)) / DAY) + 1 : Number.parseInt(range, 10);
        const rows = [];
        for (let index = days - 1; index >= 0; index -= 1) {
            const key = new Date(Date.parse(`${endKey}T00:00:00Z`) - index * DAY).toISOString().slice(0, 10);
            const row = byDay.get(key);
            rows.push({ day: key, events: row?.events || 0, visits: row?.visits || 0, visitors: row?.cohortSize || 0 });
        }
        return rows;
    }

    function paintChart(trend) {
        const rows = filledTrend(trend);
        const box = $('[data-chart]');
        if (!rows.length) { box.innerHTML = '<p class="muted small">No activity in this range yet.</p>'; return; }
        const max = Math.max(1, ...rows.map((row) => row.events));
        const width = rows.length * 10;
        const gap = rows.length > 120 ? 0 : 2;
        const barsSvg = rows.map((row, index) => {
            const height = (row.events / max) * 100;
            return `<rect class="bar" x="${index * 10 + gap / 2}" y="${100 - height}" width="${10 - gap}" height="${Math.max(height, row.events ? 0.8 : 0)}"><title>${day(`${row.day}T00:00:00Z`)}: ${fmt(row.events)} events, ${fmt(row.visits)} visits, ${fmt(row.visitors)} visitors</title></rect>`;
        }).join('');
        const line = rows.map((row, index) => `${index * 10 + 5},${100 - (row.visits / max) * 100}`).join(' ');
        box.innerHTML = `<span class="peak">${compact(max)}</span>
            <svg viewBox="0 0 ${width} 100" preserveAspectRatio="none" role="img" aria-label="Events and visits per day">
                <line class="grid" x1="0" x2="${width}" y1="50" y2="50"></line><line class="grid" x1="0" x2="${width}" y1="100" y2="100"></line>
                ${barsSvg}<polyline class="line" points="${line}"></polyline>
            </svg>
            <span class="axis"><span>${day(`${rows[0].day}T00:00:00Z`)}</span><span>Today</span></span>`;
        const best = rows.reduce((top, row) => (row.events > top.events ? row : top), rows[0]);
        set('[data-in="day"]', best.events ? day(`${best.day}T00:00:00Z`) : '–');
        set('[data-in="day-n"]', best.events ? `${fmt(best.events)} events · ${fmt(best.visits)} visits` : '');
    }

    $$('[data-range] [data-r]').forEach((button) => button.addEventListener('click', () => {
        range = button.dataset.r;
        $$('[data-range] [data-r]').forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
        loadGlobe();
    }));

    // ------------------------------------------------------------ places
    const search = $('[data-place-q]');
    let placeLimit = 100;
    let matchingPlaces = [];
    function paintPlaces() {
        const query = search.value.trim().toLowerCase();
        const matches = points.filter((point) => !query || `${point.label} ${countryName(point.country)}`.toLowerCase().includes(query));
        const sort = $('[data-place-sort]').value;
        matches.sort((a, b) => sort === 'name' ? a.label.localeCompare(b.label) : Number(b[sort] || 0) - Number(a[sort] || 0));
        matchingPlaces = matches;
        $('[data-place-count]').textContent = `Showing ${fmt(Math.min(placeLimit, matches.length))} of ${fmt(matches.length)} places${query ? ` (${fmt(points.length)} total)` : ''}`;
        $('[data-place-more]').hidden = matches.length <= placeLimit;
        const max = Math.max(1, ...matches.map((point) => point.totalEvents || 0));
        $('[data-places]').innerHTML = matches.slice(0, placeLimit).map((point) => `<li><button class="place" type="button" data-key="${escapeHtml(point.key)}"><i style="width:${Math.max(2, Math.round(((point.totalEvents || 0) / max) * 100))}%"></i><span>${escapeHtml(point.label)}</span><b>${compact(point.totalEvents)} <small>${compact(point.totalVisits)} visits</small></b></button></li>`).join('') || '<li class="muted small">No places match.</li>';
    }
    search.addEventListener('input', () => { placeLimit = 100; paintPlaces(); });
    $('[data-place-sort]').addEventListener('change', () => { placeLimit = 100; paintPlaces(); });
    $('[data-place-more]').addEventListener('click', () => { placeLimit += 100; paintPlaces(); });
    function exportCsv(name, columns, rows) {
        // Neutralize spreadsheet formula prefixes, including whitespace before one.
        const cell = (value) => { const text = String(value ?? ''); return `"${(/^[\s]*[=+@-]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`; };
        const url = URL.createObjectURL(new Blob(['\ufeff', [columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
        const link = Object.assign(document.createElement('a'), { href: url, download: name });
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    $('[data-place-export]').addEventListener('click', () => exportCsv(`abs-places-${range}.csv`, ['Place', 'Country', 'Events', 'Visits', 'Visitors'], matchingPlaces.map((point) => [point.label, point.country, point.totalEvents, point.totalVisits, point.uniqueVisitors])));
    $('[data-places]').addEventListener('click', (event) => {
        const button = event.target.closest('[data-key]');
        if (button) openPlace(button.dataset.key);
    });

    async function openPlace(key) {
        if (!key) return;
        root.dataset.statsShow = 'intel';
        $$('[data-stats-tab]').forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.statsTab === 'intel')));
        showIntel('places');
        world.select(key);
        const list = $('[data-places-list]');
        const detail = $('[data-place-detail]');
        list.hidden = true;
        detail.hidden = false;
        detail.innerHTML = '<p class="muted small">Loading place…</p>';
        try {
            const { data } = await getJson(`/api/community?action=globe-point&key=${encodeURIComponent(key)}`);
            const s = data.summary || {};
            const rows = (items, label = (row) => escapeHtml(row.key)) => `<ol class="bars">${bars((items || []).slice(0, 6).map((row) => ({ label: label(row), value: row.count })))}</ol>`;
            detail.innerHTML = `
                <div class="pd-head"><button class="btn btn-sm" type="button" data-place-back>Back</button><div><h3>${escapeHtml(s.label || key)}</h3><small>First seen ${day(s.firstSeen)} · last seen ${day(s.lastSeen)}</small></div></div>
                <div class="pd-nums">
                    <div><b>${compact(s.totalEvents)}</b><span>Events</span></div>
                    <div><b>${compact(s.totalVisits)}</b><span>Visits</span></div>
                    <div><b>${compact(s.pageViews)}</b><span>Page views</span></div>
                    <div><b>${compact(s.uniqueVisitors)}</b><span>Visitors</span></div>
                </div>
                <div class="pd-cols">
                    <section><h4>Actions</h4>${rows(data.actions)}</section>
                    <section><h4>Pages</h4>${rows(data.pages)}</section>
                    <section><h4>Devices</h4>${rows(data.devices, (row) => escapeHtml([row.device, row.browser, row.os].filter(Boolean).join(' · ') || 'Unknown'))}</section>
                </div>
                ${isOwner() ? '<section><h4 class="sub-h">Latest events here (owner only)</h4><ol class="ev-list" data-place-events><li class="muted small">Loading…</li></ol></section>' : ''}`;
            if (isOwner()) {
                const epoch = ownerEpoch;
                const list = detail.querySelector('[data-place-events]');
                const { events } = await loadEventPage({ key });
                if (epoch === ownerEpoch && isOwner() && list.isConnected) {
                    list.innerHTML = events.map((event, i) => eventRow(event, i)).join('') || '<li class="muted small">No events.</li>';
                }
            }
        } catch {
            detail.innerHTML = '<div class="pd-head"><button class="btn btn-sm" type="button" data-place-back>Back</button></div><p class="muted small">This place is unavailable right now.</p>';
        }
    }
    $('[data-place-detail]').addEventListener('click', (event) => {
        if (!event.target.closest('[data-place-back]')) return;
        $('[data-place-detail]').hidden = true;
        $('[data-places-list]').hidden = false;
        world.select(null);
    });

    // ------------------------------------------------------------ owner tools: Live, Events, Settings
    const eventList = $('[data-ev-list]');
    const filters = $('[data-ev-filters]');
    const initialTypeCount = filters.elements.eventType.options.length;
    let cursor = null;
    let ownerView = 'stream';
    let visitorFilter = null;
    let liveTimer = 0;

    const link = (url, text) => (url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(text)}</a>` : escapeHtml(text));
    const quote = (text, max = 90) => {
        const clean = String(text || '').replace(/\s+/g, ' ').trim();
        return clean ? `“${escapeHtml(clean.length > max ? `${clean.slice(0, max - 1)}…` : clean)}”` : '';
    };
    const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return null; } };
    const external = (url) => url && url !== 'Direct' && !/animalbattlestats\.com/.test(url);
    const isGuest = (name) => !name || name === 'Anonymous';
    const staffName = row => [row.username || row.who, row.shownAs].filter(Boolean).join(' · ');

    // Who did it: a player (their profile) or a guest by their tag (tap to follow them).
    function whoHtml(event) {
        if (event.accountId || !isGuest(event.username)) {
            const name = event.currentName || event.username;
            const url = '#events/' + encodeURIComponent(name) + '/' + (event.accountId || 'open');
            // The name everybody sees comes first, the one for signing in and an older one after it.
            const seen = event.shownAs || event.username;
            const also = [...new Set([event.username, name])].filter((other) => other !== seen);
            return `<b><a href="${escapeHtml(url)}">${[seen, ...also].map(escapeHtml).join(' · ')}</a></b>`;
        }
        return event.visitor
            ? `<button type="button" class="link-btn" data-ev-follow="${escapeHtml(event.visitor)}" title="Show only this visitor">Guest ${escapeHtml(event.visitor)}</button>`
            : '<b>Guest</b>';
    }

    // What happened, in words: "landed on Cassowary from google.com".
    function whatHtml(event) {
        const d = event.details || {};
        const page = event.pageLabel ? link(event.pageUrl, event.pageLabel) : '';
        switch (event.eventType) {
            case 'site_visit': {
                if (Number(d.pages) > 1) return `opened ${page} <small>· page ${d.pages}</small>`;
                const from = external(event.referrer) ? ` <small>from ${escapeHtml(hostOf(event.referrer) || event.referrer)}</small>` : '';
                const back = Number(d.visitNumber) > 1 ? ` <span class="ev-tag">visit ${d.visitNumber}</span>` : Number(d.visitNumber) === 1 ? ' <span class="ev-tag">new</span>' : '';
                return `landed on ${page}${from}${back}`;
            }
            case 'site_leave': return `left${d.duration ? ` after ${escapeHtml(d.duration)}` : ''}${page ? ` from ${page}` : ''}${d.pages ? ` <small>· ${d.pages} pages</small>` : ''}`;
            case 'vote': return String(d.animal || '').includes(' vs ')
                ? `called <b>${escapeHtml(d.voteType || '?')}</b> in ${escapeHtml(d.animal)}`
                : `${d.voteType === 'up' ? 'upvoted' : 'downvoted'} ${escapeHtml(d.animal || 'an animal')}`;
            case 'vote_changed': return `changed their vote on ${escapeHtml(d.animal || 'an animal')}`;
            case 'vote_removed': return `removed their vote on ${escapeHtml(d.animal || 'an animal')}`;
            case 'fight': return `ran a fight: ${escapeHtml(d.animal1 || '?')} vs ${escapeHtml(d.animal2 || '?')}`;
            case 'comment': return `commented on ${escapeHtml(d.target || 'a page')} ${quote(d.content)}`;
            case 'comment_reply': return `replied to ${escapeHtml(d.replyTo || 'a comment')} on ${escapeHtml(d.target || 'a page')} ${quote(d.content)}`;
            case 'comment_upvote': return `upvoted ${escapeHtml(d.commentAuthor || 'a')}'s comment on ${escapeHtml(d.target || 'a page')}`;
            case 'comment_downvote': return `downvoted ${escapeHtml(d.commentAuthor || 'a')}'s comment on ${escapeHtml(d.target || 'a page')}`;
            case 'comment_deleted': return `deleted a comment on ${escapeHtml(d.target || 'a page')}`;
            case 'chat_message': return `in the arena: ${quote(d.content)}`;
            case 'chat_reply': return `replied in the arena: ${quote(d.content)}`;
            case 'tournament_complete': return `finished a ${d.bracketSize || '?'}-animal tournament, won by <b>${escapeHtml(d.champion || '?')}</b>`;
            case 'tournament_quit': return `quit a tournament at ${d.completedMatches || 0}/${d.totalMatches || 0}`;
            case 'level_up': return `reached level ${d.level || '?'}`;
            case 'roblox_cards': return `brought <b>${Number(d.count) || 0}</b> card${Number(d.count) === 1 ? '' : 's'} over from Roblox <small>· ${escapeHtml(d.cards || '')}</small>`;
            case 'card_collected': return `collected the <b>${escapeHtml(d.card || '?')}</b> card <small>· ${escapeHtml({ starter: 'starter', daily: 'card of the day', call: 'fight call', tournament: 'tournament', shop: 'bought', roblox: 'Roblox' }[d.from] || d.from || '')}</small>`;
            case 'prestige': return `prestiged to ${d.prestige || '?'}`;
            case 'profile_update': return d.oldName ? `changed the name from <b>${escapeHtml(d.oldName)}</b> to <b>${escapeHtml(d.newName)}</b>${d.by ? ' <small>· by staff</small>' : ''}` : 'changed the name';
            default: return escapeHtml((EVENT_NAMES[event.eventType] || event.eventType).toLowerCase());
        }
    }

    const ICONS = { card_collected: '🃏', roblox_cards: '🎮', site_visit: '👀', site_leave: '👋', login: '🔓', logout: '🔒', signup: '🎉', vote: '🗳️', vote_changed: '🔄', vote_removed: '🗑️', fight: '⚔️', comment: '💬', comment_reply: '↩️', comment_deleted: '🗑️', comment_upvote: '👍', comment_downvote: '👎', chat_message: '💬', chat_reply: '↩️', tournament_complete: '🏆', tournament_quit: '🚪', prestige: '✨', level_up: '⭐' };
    const VERBS = { login: 'logged in', logout: 'logged out', signup: 'signed up' };

    function detailRows(event) {
        const d = { ...(event.details || {}) };
        const rows = [];
        const add = (label, html) => { if (html) rows.push(`<dt>${label}</dt><dd>${html}</dd>`); };
        add('When', escapeHtml(new Date(event.occurredAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'medium' })));
        if (event.pageLabel) add('Page', `${link(event.pageUrl, event.pageLabel)} <small>${escapeHtml(event.pageKind || '')} · ${escapeHtml(`${event.page || ''}${event.search || ''}`)}</small>`);
        if (Array.isArray(event.path) && event.path.length) add('Their visit', event.path.map(escapeHtml).join(' → '));
        if (d.lastVisitAt) add('Last visit', `${escapeHtml(ago(d.lastVisitAt))}${d.visitNumber ? ` · this is visit ${d.visitNumber}` : ''}`);
        if (external(event.referrer)) add('Came from', link(event.referrer, event.referrer));
        if (!isGuest(event.username)) add('Player', whoHtml(event));
        if (event.visitor) add('Visitor', `Guest ${escapeHtml(event.visitor)} · <button type="button" class="link-btn" data-ev-follow="${escapeHtml(event.visitor)}">only this visitor</button>`);
        add('Where', escapeHtml([event.location?.city, event.location?.region, countryName(event.location?.country)].filter((part) => part && part !== 'Unknown').join(', ')));
        add('Device', escapeHtml([event.device, event.browser, event.os, event.screenSize, event.language].filter(Boolean).join(' · ')));
        ['pages', 'visitNumber', 'lastVisitAt', 'duration', 'seconds'].forEach((key) => delete d[key]);
        for (const [key, value] of Object.entries(d)) {
            if (value === null || value === undefined || value === '') continue;
            const text = Array.isArray(value) ? value.map((item) => (typeof item === 'object' ? Object.values(item).join(' beat ') : item)).join(', ') : typeof value === 'object' ? JSON.stringify(value) : String(value);
            add(escapeHtml(key.replace(/([A-Z])/g, ' $1').toLowerCase()), escapeHtml(text.slice(0, 600)));
        }
        return rows.join('');
    }

    // Contacts are returned only for accounts confidently resolved by the owner API.
    // The address can change after signup. One Tap describes how the account began.
    function contactLine(event, extra) {
        const info = event.ownerAccount;
        let contact = '';
        if (info && typeof info.email === 'string' && info.email) {
            contact = `<span class="ev-address" dir="auto" title="Current account email" data-clarity-mask="true" data-nosnippet>${escapeHtml(info.email)}</span>`;
        } else if (info?.email === null) {
            contact = '<span class="ev-no-address">No email</span>';
        } else if (event.accountId || !isGuest(event.username)) {
            contact = '<span class="ev-no-address">Email unavailable</span>';
        }
        return `<span class="ev-subline">${contact}${extra ? `<span>${escapeHtml(extra)}</span>` : ''}</span>`;
    }

    function signupMark(event) {
        if (!event) return { style: '', label: '' };
        const tap = event.ownerAccount?.oneTap === true;
        return {
            style: tap ? 'ev-signup ev-tap' : 'ev-signup',
            label: `<span class="ev-badge">${tap ? 'One Tap sign-up' : 'Sign-up'}</span>`
        };
    }

    // More only appends. A row's position identifies it even when every visible label matches.
    const openRows = () => new Set([...eventList.querySelectorAll('details[data-ev-row][open]')].map(el => Number(el.dataset.evRow)));
    function eventRow(event, index, expanded) {
        const mark = signupMark(event.eventType === 'signup' ? event : null);
        const what = event.eventType === 'signup' ? '' : VERBS[event.eventType] || whatHtml(event);
        const where = [event.location?.city, event.location?.region, event.location?.country].filter(Boolean).join(', ');
        const extra = [where, [event.device, event.browser].filter(Boolean).join(' '), event.eventType !== 'site_visit' && event.pageLabel ? `on ${event.pageLabel}` : ''].filter(Boolean).join(' · ');
        const icon = mark.label || `<span class="ev-type" aria-hidden="true">${ICONS[event.eventType] || '•'}</span>`;
        return `<li><details data-ev-row="${index}"${expanded?.has(index) ? ' open' : ''}><summary class="${mark.style}">
            <span class="what">${icon}${shownPerson && event.username === shownPerson.username ? '' : whoHtml(event) + ' '}${what}</span>
            <span class="when"><small>${ago(event.occurredAt)}</small></span>
            ${contactLine(event, extra)}
        </summary><dl class="ev-more">${detailRows(event)}</dl></details></li>`;
    }

    async function eventData(params) {
        const epoch = ownerEpoch;
        try {
            return await getJson(`/api/community?${params}`);
        } catch (error) {
            // A denial also invalidates a retained list, but never a later owner's session.
            if (epoch === ownerEpoch && (error.status === 401 || error.status === 403)) changeOwner(false);
            throw error;
        }
    }
    async function loadEventPage(query) {
        const params = new URLSearchParams({ action: 'admin-analytics', limit: '40' });
        for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
        const body = await eventData(params);
        // During a rolling deploy an older server can silently ignore a new shortcut.
        if (query.area && body.data?.filters?.area !== query.area) {
            throw new Error('Location shortcuts are updating. Try Refresh in a moment.');
        }
        const events = body.data?.events || [];
        return { events, person: body.data?.person, total: body.data?.total, next: body.data?.nextCursor || null };
    }

    let grouped = false;
    const personKey = (ev) => ev.accountId || (isGuest(ev.username) ? `guest-${ev.visitorPseudonym || ev.id}` : `player-${ev.username}`);
    function paintGroups(fromTimeline = false) {
        const expanded = openRows();
        const events = loadedEvents;
        const groups = new Map();
        for (const [index, ev] of events.entries()) {
            const key = personKey(ev);
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(index);
        }
        const opened = new Set($$('.ev-group > details[open]').map((detail) => detail.dataset.group));
        if (fromTimeline) for (const index of expanded) opened.add(personKey(events[index]));
        eventList.innerHTML = [...groups].map(([key, indices]) => {
            const entries = indices.map(i => events[i]);
            const first = entries[0];
            const location = entries.find((entry) => entry.location?.city || entry.location?.country)?.location;
            const place = [location?.city, location?.region, location?.country].filter(Boolean).join(', ');
            const actions = entries.filter((ev) => !['site_visit', 'site_leave'].includes(ev.eventType)).length;
            const mark = signupMark(entries.find(entry => entry.eventType === 'signup'));
            return `<li class="ev-group"><details data-group="${escapeHtml(key)}" ${opened.has(key) ? 'open' : ''}>
                <summary class="${mark.style}"><span class="what">▸ ${mark.label}${whoHtml(first)} · ${fmt(entries.length)} loaded · ${fmt(actions)} ${actions === 1 ? 'action' : 'actions'}</span>
                <span class="when"><small>${ago(first.occurredAt)}</small></span>
                ${contactLine(first, [place, first.pageLabel, first.device].filter(Boolean).join(' · '))}</summary>
                <ol class="ev-list"></ol></details></li>`;
        }).join('') || '<li class="muted small">No events match.</li>';
        // Build the detailed rows only for groups that are opened.
        for (const detail of $$('.ev-group > details')) {
            const list = detail.querySelector('ol');
            const expand = () => {
                if (detail.open && !list.childElementCount) list.innerHTML = groups.get(detail.dataset.group).map(i => eventRow(events[i], i, expanded)).join('');
            };
            detail.addEventListener('toggle', expand);
            expand();
        }
    }
    $$('[data-ev-mode]').forEach((button) => button.addEventListener('click', () => {
        const next = button.dataset.evMode === 'people';
        if (grouped === next) return;
        grouped = next;
        $$('[data-ev-mode]').forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
        if (!loadedEvents.length) return;
        eventList.scrollTop = 0;
        if (grouped) paintGroups(true);
        else {
            const expanded = openRows();
            eventList.innerHTML = loadedEvents.map((event, i) => eventRow(event, i, expanded)).join('');
        }
    }));

    let loadedEvents = [];
    let stale = false;
    const staleNotice = 'Refresh failed. Showing earlier events. Tap Refresh to retry.';
    // Settings can also update the exclusion field without firing an input event.
    let loadedFilters = null;
    const filterKey = () => JSON.stringify([...new FormData(filters), filters.dataset.area, filters.dataset.period, visitorFilter, oldestFirst]);
    function discardEvents() {
        loadedEvents = [];
        loadedFilters = null;
        stale = false;
        cursor = null;
        shownPerson = null;
        eventList.replaceChildren();
        $('[data-ev-more]').hidden = true;
        $('[data-ev-visitor-name]').replaceChildren();
        $('[data-ev-summary]').textContent = '';
    }
    let shownPerson = null; // whose page this is: their name stands on top, so the rows leave it out
    let oldestFirst = false;
    let eventRequest = 0;
    let eventTotal = null;
    let loadingEvents = false;
    let savedExclusions = new Map();
    // Keep one list in this mounted owner view only. Reuse its actual nodes so
    // expanded groups, event details and the tapped link survive the round trip.
    let returnView = null;
    function rememberList(link) {
        if (!isOwner() || !loadedEvents.length || visitorFilter || filters.elements.account.value || !eventList.contains(link)) return;
        const scroll = [];
        for (let el = eventList; el; el = el.parentElement) {
            if (el.scrollHeight > el.clientHeight || el === eventList || el === document.scrollingElement) scroll.push([el, el.scrollTop]);
        }
        returnView = {
            owner: ownerKey(), link, scroll, grouped, stale, events: loadedEvents.slice(), total: eventTotal, next: cursor,
            nodes: [...eventList.childNodes], open: filters.closest('details').open, presets: { ...filters.dataset },
            fields: [...filters.elements].filter(el => el.name).map(el => ({
                el, value: el.value, checked: el.checked, options: el.options && [...el.options]
            }))
        };
    }
    function restoreList() {
        const saved = returnView;
        returnView = null;
        if (!saved || !isOwner() || saved.owner !== ownerKey() || showing !== 'events' || ownerView !== 'stream') return false;
        ++optionsRequest;
        clearFilters();
        for (const { el, value, checked, options } of saved.fields) {
            if (options) el.replaceChildren(...options);
            el.value = value;
            if (el.type === 'checkbox') el.checked = checked;
        }
        Object.assign(filters.dataset, saved.presets);
        filters.closest('details').open = saved.open;
        loadEvents(true, { saved });
        return true;
    }
    // On a phone the whole page scrolls: whoever was tapped far down in the list has to be on the screen.
    const toPerson = () => $('[data-ev-pane="stream"]').scrollIntoView({ block: 'start', behavior: 'instant' });
    // turned: the same person's events the other way round. The card and the place on the page stay.
    async function loadEvents(fresh, { turned = false, saved = null, refresh = false } = {}) {
        if (!isOwner()) return;
        if (!fresh && loadingEvents) return;
        syncShortcuts();
        loadingEvents = true;
        $('[data-ev-refresh]').disabled = true;
        $('[data-ev-more]').disabled = true;
        const request = ++eventRequest;
        // Only an explicit refresh can reuse the same view. Keep the DOM and cursor until its replacement arrives.
        let holding = refresh && loadedEvents.length > 0 && loadedFilters === filterKey();
        if (fresh && !holding) {
            if (!turned) discardEvents();
            else { cursor = null; loadedEvents = []; $('[data-ev-more]').hidden = true; }
            eventList.scrollTop = 0;
            if (!turned) eventList.innerHTML = '<li class="muted small">Loading events…</li>';
        }
        const form = new FormData(filters);
        let since = filters.dataset.since;
        // Keep the cutoff fixed across cursor pages. Refresh starts a new time window.
        if (fresh && !saved && filters.dataset.period) {
            const period = filters.dataset.period;
            const cutoff = new Date();
            if (period === 'today') cutoff.setHours(0, 0, 0, 0);
            else cutoff.setTime(cutoff.getTime() - DAY * (period === 'week' ? 7 : 1));
            since = cutoff.toISOString();
            if (!holding) filters.dataset.since = since;
        }
        const activeFilters = [...form.values()].filter((value) => String(value).trim()).length + Number(Boolean(visitorFilter)) + Number(Boolean(filters.dataset.since));
        $('[data-ev-filter-count]').textContent = activeFilters ? `· ${activeFilters} active` : '';
        const type = String(form.get('eventType') || '');
        showSample('stream', !form.get('account') && form.get('audience') !== 'accounts' && (!type || type === 'site_visit' || type === 'site_leave'));
        $('[data-ev-visitor]').hidden = !visitorFilter && !form.get('account');
        if (fresh) {
            $('[data-ev-order]').hidden = !form.get('account');
            $('[data-ev-order]').textContent = oldestFirst ? 'Newest first' : 'Oldest first';
        }
        if (fresh && !turned && !holding) {
            const pane = $('[data-ev-pane="stream"]');
            pane.toggleAttribute('data-person', Boolean(form.get('account')));
            pane.scrollTop = 0;
            if (form.get('account')) toPerson();
            $('[data-ev-visitor-name]').className = '';
            $('[data-ev-visitor-clear]').hidden = false;
        }
        const [encoded, accountId] = String(form.get('account') || '').split('/');
        const account = decodeURIComponent(encoded);
        const hidden = String(form.get('exclude') || '').split(',').map(s => s.trim()).filter(Boolean);
        if (fresh && !turned && !holding) $('[data-ev-visitor-name]').textContent = visitorFilter ? `Guest ${visitorFilter}` : account;
        let arrived = false;
        try {
            const page = saved || await loadEventPage({
                eventType: type === '-views' ? '' : type,
                hideViews: type === '-views' ? '1' : '',
                user: String(form.get('user') || '').trim(),
                page: String(form.get('page') || '').trim(),
                visitor: visitorFilter,
                hideMe: form.get('hideMe'),
                exclude: hidden.filter(name => !savedExclusions.has(name)).join(','),
                excludeIds: hidden.map(name => savedExclusions.get(name)).filter(Boolean).join(','),
                from: form.get('from') ? `${form.get('from')}T00:00:00.000Z` : '',
                to: form.get('to') ? `${form.get('to')}T23:59:59.999Z` : '',
                country: form.get('country'),
                area: filters.dataset.area,
                region: form.get('region'),
                city: form.get('city'),
                audience: form.get('audience'),
                account, ...(accountId === 'open' ? { open: '1' } : { accountId }),
                order: account && oldestFirst ? 'oldest' : '',
                device: form.get('device'),
                ...(since ? { from: since } : {}),
                cursor: fresh ? null : cursor
            });
            if (request !== eventRequest || !isOwner()) return;
            if (holding) {
                holding = false;
                discardEvents();
                if (since) filters.dataset.since = since;
                $('[data-ev-visitor-name]').textContent = visitorFilter ? `Guest ${visitorFilter}` : account;
                $('[data-ev-visitor-clear]').hidden = false;
            }
            if (fresh) stale = Boolean(saved?.stale);
            if (saved) {
                $('[data-ev-mode="' + (saved.grouped ? 'people' : 'time') + '"]').click();
                loadedEvents = saved.events;
            } else loadedEvents.push(...page.events);
            if (fresh) eventTotal = page.total;
            if (fresh && !turned && page.person) {
                const { showHistory } = await import('./owner-events.js');
                if (request !== eventRequest || !isOwner()) return;
                // Pin the account for pagination even if the name changes while the page is open.
                const selected = filters.elements.account;
                const pinned = encoded + '/' + page.person.id;
                if (![...selected.options].some(option => option.value === pinned)) selected.add(new Option(page.person.username, pinned));
                selected.value = pinned;
                history.replaceState(history.state, '', '#events/' + pinned);
                if (page.person.private) {
                    shownPerson = page.person;
                    $('[data-ev-visitor-clear]').hidden = true;
                    showHistory($('[data-ev-visitor-name]'), page.person, postJson, follow, () => $('[data-ev-visitor-clear]').click());
                }
                arrived = true;
            }
            $('[data-ev-summary]').textContent = account ? `${eventTotal > loadedEvents.length ? `${fmt(loadedEvents.length)} of ` : ''}${fmt(eventTotal ?? loadedEvents.length)} event${eventTotal === 1 ? '' : 's'}, ${oldestFirst ? 'oldest' : 'newest'} first`
                : `${fmt(loadedEvents.length)} loaded${eventTotal == null ? '' : ` of ${fmt(eventTotal)} matching events`} · ${fmt(new Set(loadedEvents.map(personKey)).size)} accounts or guests${filters.dataset.since ? ` · since ${new Date(filters.dataset.since).toLocaleString()}` : ''}`;
            if (fresh) loadedFilters = filterKey();
            if (stale) $('[data-ev-summary]').textContent = staleNotice;
            if (fresh) eventList.innerHTML = '';
            if (saved) eventList.replaceChildren(...saved.nodes);
            else if (grouped) paintGroups();
            else {
                const offset = loadedEvents.length - page.events.length;
                const rows = page.events.map((event, i) => eventRow(event, offset + i)).join('');
                eventList.insertAdjacentHTML('beforeend', rows || (fresh ? '<li class="muted small">No events match.</li>' : ''));
            }
            cursor = page.next;
            $('[data-ev-more]').hidden = !cursor;
            if (arrived) toPerson();
            if (saved) {
                saved.link.focus({ preventScroll: true });
                for (const [el, top] of saved.scroll) el.scrollTop = top;
            }
        } catch (error) {
            if (request !== eventRequest || !isOwner()) return;
            const outage = error instanceof TypeError || error.status === 429 || error.status >= 500;
            if ((!fresh && stale) || (holding && outage && loadedFilters === filterKey())) {
                stale = true;
                $('[data-ev-summary]').textContent = staleNotice;
                return;
            }
            if (holding) discardEvents();
            if (fresh) eventList.innerHTML = '<li class="muted small">Events could not be loaded. Use Refresh to try again.</li>';
            $('[data-ev-summary]').textContent = `${loadedEvents.length ? `${fmt(loadedEvents.length)} events kept. ` : ''}${error.message || 'Events are unavailable right now.'}`;
        } finally {
            if (request === eventRequest) { loadingEvents = false; $('[data-ev-more]').disabled = false; $('[data-ev-refresh]').disabled = false; }
        }
    }
    let filterTimer = 0;
    let optionsRequest = 0;
    // Independent controls: "Sign-ups" + "7 days" + "Houston area" is one server query.
    const kinds = { all: '', signup: 'signup', actions: '-views' };
    function syncShortcuts() {
        const { country, region, city, eventType } = filters.elements;
        const place = city.value || region.value ? '' : filters.dataset.area ||
            (country.value === 'US' ? 'us' : country.value ? '' : 'all');
        $$('[data-ev-place]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.evPlace === place)));
        $$('[data-ev-preset]').forEach(button => {
            const preset = button.dataset.evPreset;
            const active = preset in kinds ? kinds[preset] === eventType.value : filters.dataset.period === preset;
            button.setAttribute('aria-pressed', String(active));
        });
    }
    $$('[data-ev-place]').forEach(button => button.addEventListener('click', () => {
        clearTimeout(filterTimer);
        const place = button.dataset.evPlace;
        const { country, region, city } = filters.elements;
        // Presets also work before the choices arrive or when a location has zero events.
        if (place !== 'all' && ![...country.options].some(o => o.value === 'US')) country.add(new Option('United States', 'US'));
        country.value = place === 'all' ? '' : 'US';
        region.value = city.value = '';
        if (place === 'texas' || place === 'houston') filters.dataset.area = place;
        else delete filters.dataset.area;
        loadFilterOptions();
        loadEvents(true);
    }));
    async function loadFilterOptions() {
        const request = ++optionsRequest;
        const params = new URLSearchParams({ action: 'admin-analytics', options: '1', country: filters.elements.country.value, region: filters.elements.region.value });
        const area = filters.dataset.area;
        if (area) params.set('area', area);
        try {
            const body = await eventData(params);
            if (request !== optionsRequest) return;
            const options = body.data?.options || {};
            for (const [field, key, all] of [['country', 'countries', 'All countries'], ['region', 'regions', 'All states / regions'], ['city', 'cities', 'All cities'], ['account', 'accounts', 'Any account']]) {
                const select = filters.elements[field];
                const chosen = select.value;
                const rows = [...(options[key] || [])].sort((a,b) => String(a._id).localeCompare(String(b._id)));
                const hint = field === 'region' && area ? 'Texas (preset)' :
                    field === 'city' && area === 'houston' ? 'Houston area (preset)' : all;
                select.replaceChildren(new Option(hint, ''));
                for (const row of rows) {
                    const label = field === 'country' ? countryName(row._id) : row._id;
                    const value = field === 'account' ? encodeURIComponent(row._id) + '/' + (row.accountId || 'open') : row._id;
                    select.add(new Option(`${label}${row.deleted ? ' (deleted)' : row.open ? ' (by name)' : ''} · ${fmt(row.count)}`, value));
                }
                if (chosen && ![...select.options].some(o => o.value === chosen)) select.add(new Option(chosen.split('/')[0], chosen));
                select.value = chosen;
            }
            const types = filters.elements.eventType;
            for (const row of options.eventTypes || []) if (![...types.options].some((option) => option.value === row._id)) types.add(new Option(EVENT_NAMES[row._id] || row._id.replaceAll('_', ' '), row._id));
            $('[data-ev-options-status]').textContent = 'Choices reflect stored events. Country narrows states; state narrows cities.';
        } catch {
            if (request === optionsRequest) $('[data-ev-options-status]').textContent = 'Filter choices could not load. Refresh Events to retry; other filters still work.';
        }
    }
    filters.addEventListener('input', (event) => {
        // Invalidate the previous reply immediately, before the debounced load.
        ++eventRequest;
        discardEvents();
        loadingEvents = false;
        $('[data-ev-refresh]').disabled = false;
        if (event.target.name === 'account') history.replaceState(history.state, '', event.target.value ? '#events/' + event.target.value : '#events');
        if (['country', 'region'].includes(event.target.name)) {
            delete filters.dataset.area;
            if (event.target.name === 'country') filters.elements.region.value = '';
            filters.elements.city.value = '';
            loadFilterOptions();
        }
        if (['from', 'to'].includes(event.target.name)) {
            delete filters.dataset.since;
            delete filters.dataset.period;
        }
        syncShortcuts();
        clearTimeout(filterTimer); filterTimer = setTimeout(() => loadEvents(true), 300);
    });
    filters.addEventListener('submit', (event) => event.preventDefault());
    function clearFilters() {
        clearTimeout(filterTimer);
        filters.reset();
        filters.elements.exclude.value = '';
        delete filters.dataset.area;
        delete filters.dataset.since;
        delete filters.dataset.period;
        visitorFilter = null;
        syncShortcuts();
    }
    $('[data-ev-reset]').addEventListener('click', () => {
        returnView = null;
        history.replaceState(history.state, '', '#events');
        clearFilters();
        loadFilterOptions();
        loadEvents(true);
    });
    $('[data-ev-refresh]').addEventListener('click', () => { clearTimeout(filterTimer); loadFilterOptions(); loadEvents(true, { refresh: true }); });
    $$('[data-ev-preset]').forEach((button) => button.addEventListener('click', () => {
        clearTimeout(filterTimer);
        const preset = button.dataset.evPreset;
        if (preset in kinds) {
            filters.elements.eventType.value = kinds[preset];
        } else {
            filters.elements.from.value = filters.elements.to.value = '';
            if (filters.dataset.period === preset) {
                delete filters.dataset.since;
                delete filters.dataset.period;
            } else {
                filters.dataset.period = preset;
            }
        }
        loadEvents(true);
    }));
    $('[data-ev-export]').addEventListener('click', () => exportCsv('abs-events-loaded.csv', ['UTC time', 'Event', 'Player', 'Audience', 'Visitor', 'Page', 'Country', 'State / region', 'City', 'Device', 'Browser', 'OS'], loadedEvents.map((event) => [event.occurredAt, event.eventType, event.username, isGuest(event.username) ? 'Guest' : 'Account', event.visitorPseudonym, event.page, event.location?.country, event.location?.region, event.location?.city, event.device, event.browser, event.os])));
    $('[data-ev-profile-defaults]').addEventListener('click', async (event) => {
        if (!isOwner()) return;
        const epoch = ownerEpoch;
        const button = event.currentTarget;
        button.disabled = true;
        try {
            const result = await postJson('/api/auth?action=assign-profile-animals', {});
            if (epoch !== ownerEpoch || !isOwner()) return;
            $('[data-ev-profile-result]').textContent = result.ok
                ? `${fmt(result.body.data.assigned)} profile animals assigned. ${fmt(result.body.data.remaining)} accounts still need one. Existing choices were preserved.`
                : result.body.error || 'Could not assign profile animals. Try again.';
        } catch {
            if (epoch === ownerEpoch && isOwner()) $('[data-ev-profile-result]').textContent = 'Connection failed. Try again.';
        } finally { if (epoch === ownerEpoch) button.disabled = false; }
    });
    $('[data-ev-more]').addEventListener('click', () => loadEvents(false));
    $('[data-ev-order]').addEventListener('click', () => { oldestFirst = !oldestFirst; loadEvents(true, { turned: true }); });
    $('[data-ev-visitor-clear]').addEventListener('click', () => {
        history.replaceState(history.state, '', '#events');
        if (restoreList()) return;
        clearFilters();
        filters.elements.audience.value = '';
        loadFilterOptions();
        loadEvents(true);
    });

    // Following someone: a guest's tag or a player's name shows only their events.
    function follow({ visitor = null, player = null, id = '' }) {
        clearFilters();
        oldestFirst = false;
        visitorFilter = visitor;
        const account = filters.elements.account;
        const value = player && encodeURIComponent(player) + (id ? '/' + id : '');
        if (player && ![...account.options].some((option) => option.value === value)) account.add(new Option(player, value));
        account.value = value || '';
        filters.elements.hideMe.checked = false;
        if (grouped) $('[data-ev-mode="time"]').click();
        filters.elements.audience.value = player ? 'accounts' : 'guests';
        showOwner('stream');
    }
    $('[data-ip="events"]').addEventListener('click', (event) => {
        const link = event.target.closest('a[href^="#events/"], [data-ev-follow], [data-ev-player]');
        if (link && !event.defaultPrevented && !event.button && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) rememberList(link);
        if (event.target.closest('[data-gift]')) returnView = null;
        const guest = event.target.closest('[data-ev-follow]');
        const player = event.target.closest('[data-ev-player]');
        if (guest) { event.preventDefault(); follow({ visitor: guest.dataset.evFollow }); }
        if (player) { event.preventDefault(); follow({ player: player.dataset.evPlayer }); }
    });

    async function postJson(url, body) {
        if (!isOwner()) return { ok: false, body: {} };
        const epoch = ownerEpoch;
        returnView = null;
        const response = await fetch(url, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { ...headers(), 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        }).catch(() => null);
        const json = response ? await response.json().catch(() => ({})) : {};
        if (epoch !== ownerEpoch || !isOwner()) return { ok: false, body: {} };
        return { ok: Boolean(response?.ok), body: json };
    }

    // Live: who is on which page now, the last day in numbers, top pages and sources.
    const liveSummaries = ['today', 'pages', 'refs', 'players'].map(field => $(`[data-ev-${field}]`));
    async function loadLive() {
        if (!isOwner()) return;
        const request = ++liveRequest;
        showSample('live');
        try {
            const { data } = await getJson('/api/community?action=admin-overview');
            if (request !== liveRequest || !isOwner()) return;
            const online = data.online || [];
            set('[data-ev-online-n]', `${fmt(online.length)} shown`);
            $('[data-ev-online]').innerHTML = online.length
                ? online.map((row) => `<li><span><span class="dot"></span>${row.player ? whoHtml({ accountId: row.accountId, username: row.who, shownAs: row.shownAs }) : escapeHtml(row.who)}<br />${row.pageLabel ? link(row.pageUrl, row.pageLabel) : '<small>somewhere</small>'}</span><small>${ago(row.lastSeen)}</small></li>`).join('')
                : '<li class="muted small">No recent check-ins recorded.</li>';
            const t = data.today || {};
            const tiles = [['Page views', t.pageViews], ['Visits', t.visits], ['Visitors', t.visitors], ['Sign-ups', t.signups], ['Logins', t.logins], ['Fights', t.fights], ['Votes', t.votes], ['Comments', t.comments], ['Arena chat', t.chat], ['Tournaments', t.tournaments]];
            $('[data-ev-today]').innerHTML = tiles.map(([label, value]) => `<div><b>${compact(value)}</b><small>${label}</small></div>`).join('');
            $('[data-ev-pages]').innerHTML = bars((data.topPages || []).map((row) => ({ label: `${link(row.url, row.label)} <small>${escapeHtml(row.kind)}</small>`, value: row.views, note: `${fmt(row.visitors)} visitors` })), { empty: 'No page views today.' });
            $('[data-ev-refs]').innerHTML = bars((data.referrers || []).map((row) => ({ label: escapeHtml(row.host), value: row.count })), { empty: 'No referring sites recorded.' });
            $('[data-ev-players]').innerHTML = (data.players || []).length
                ? data.players.map((row) => `<li><span>${whoHtml(row)}</span><small>${fmt(row.events)} events · ${ago(row.last)}</small></li>`).join('')
                : '<li class="muted small">No signed-in players today.</li>';
            for (const panel of liveSummaries) panel.closest('section').hidden = false;
        } catch (error) {
            if (request !== liveRequest || !isOwner()) return;
            if (error.status === 401 || error.status === 403) return changeOwner(false);
            // Keep the separate Events list, but don't show old counts as current.
            for (const panel of liveSummaries) {
                panel.replaceChildren();
                panel.closest('section').hidden = true;
            }
            set('[data-ev-online-n]', '');
            $('[data-ev-online]').innerHTML = '<li class="muted small">Live numbers are unavailable. Tap Live to retry.</li>';
        }
    }

    // Settings: the accounts hidden from Events and the Roblox game link.
    function paintExclusions(data, updateFilter = true) {
        $('[data-ev-ignored]').innerHTML = (data.excludedAccounts || []).length
            ? data.excludedAccounts.map((row) => `<li>${playerLink(`/profile/${encodeURIComponent(row.username)}`, staffName(row))}<button type="button" class="btn btn-sm" data-ev-unignore="${escapeHtml(row.username)}">Show in Events</button></li>`).join('')
            : '<li class="muted small">No saved view exclusions. Every account is tracked.</li>';
        savedExclusions = new Map((data.excludedAccounts || []).filter(row => row.userId).map(row => [row.username, row.userId]));
        if (updateFilter && !filters.elements.account.value) filters.elements.exclude.value = (data.excludedAccounts || []).map((row) => row.username).join(', ');
    }
    function paintRoblox(roblox) {
        if (roblox) {
            const saves = roblox.saves || {};
            const why = { not_configured: 'Add ROBLOX_OPEN_CLOUD_KEY in Vercel.', no_access: 'In Creator Hub > Open Cloud > API Keys, give the key DataStore read access (Read Entry) for ABS_Players_v2 in this experience.', busy: 'Roblox asked us to slow down; try again in a minute.', unavailable: 'Roblox did not answer; try again in a minute.' }[saves.code] || saves.message || '';
            $('[data-ev-roblox]').innerHTML = `${saves.ok ? '✅ <b>Game saves can be read.</b>' : `⚠️ <b>Game saves can't be read.</b> ${escapeHtml(why)}`}<br /><small>${fmt(roblox.linked || 0)} linked player${roblox.linked === 1 ? '' : 's'} · ${fmt(roblox.synced || 0)} with progress brought over</small>`;
        }
    }
    async function loadSettings(preferencesOnly = false) {
        if (!isOwner()) return;
        const request = ++settingsRequest;
        const edit = settingsEdit;
        const listRequest = eventRequest;
        try {
            const body = await getJson('/api/community?action=admin-settings' + (preferencesOnly ? '&preferencesOnly=1' : ''));
            if (request !== settingsRequest || !isOwner()) return;
            // A settings edit returns exclusions only. Keep the independent game status from this read.
            if (edit === settingsEdit) paintExclusions(body.data || {}, listRequest === eventRequest);
            paintRoblox(body.data?.roblox);
        } catch {
            if (request !== settingsRequest || edit !== settingsEdit || !isOwner()) return;
            $('[data-ev-ignored]').innerHTML = '<li class="muted small">Settings are unavailable right now.</li>';
        }
    }
    async function changeSettings(change) {
        if (!isOwner()) return false;
        const edit = ++settingsEdit;
        const listRequest = eventRequest;
        const result = await postJson('/api/community?action=admin-settings', change);
        if (edit !== settingsEdit || !isOwner()) return false;
        if (!result.ok) { toast(result.body?.error || 'Could not save that'); return false; }
        ++settingsEdit; // Also retire reads that started while the edit was pending.
        paintExclusions(result.body.data || {}, listRequest === eventRequest);
        if (result.body.data?.message) toast(result.body.data.message);
        return true;
    }
    $('[data-ev-ignore]').addEventListener('submit', async (event) => {
        event.preventDefault();
        const input = event.currentTarget.elements.username;
        if (await changeSettings({ op: 'exclude', username: input.value.trim() })) input.value = '';
    });
    $('[data-ev-ignored]').addEventListener('click', async (event) => {
        const unignore = event.target.closest('[data-ev-unignore]');
        if (unignore) await changeSettings({ op: 'include', username: unignore.dataset.evUnignore });
    });

    function showOwner(view) {
        if (!isOwner()) return;
        if (view !== 'stream') returnView = null;
        ownerView = view;
        if (view !== 'settings') {
            const name = filters.elements.account.value;
            history.replaceState(history.state, '', view === 'live' ? '#live' : name ? `#events/${name}` : '#events');
        }
        $$('[data-ev-view]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.evView === view)));
        $$('[data-ev-pane]').forEach((pane) => { pane.hidden = pane.dataset.evPane !== view; });
        clearInterval(liveTimer);
        if (view === 'live') { loadLive(); liveTimer = setInterval(() => { if (showing === 'events' && ownerView === 'live' && !document.hidden && !root.hidden) loadLive(); }, 30000); }
        if (view === 'stream') {
            loadFilterOptions();
            loadEvents(true);
            // Let the first rows share the screen with the shortcuts. The tabs are one scroll back.
            if (!filters.elements.account.value && window.matchMedia('(max-width: 760px)').matches) toPerson();
        }
        if (view === 'settings') {
            loadSettings();
            const epoch = ownerEpoch;
            const request = settingsRequest;
            const current = () => epoch === ownerEpoch && isOwner();
            import('./owner-events.js').then(({ oldEvents }) => {
                if (current() && request === settingsRequest) oldEvents($('[data-old-events]'), getJson, postJson, current, () => request === settingsRequest);
            });
        }
    }
    $$('[data-ev-view]').forEach((button) => button.addEventListener('click', () => showOwner(button.dataset.evView)));
    let ownerPreferencesLoaded = false;
    function openOwnerTools() {
        const request = eventRequest;
        if (!ownerPreferencesLoaded) { ownerPreferencesLoaded = true; loadSettings(true).then(() => { if (request === eventRequest && isOwner() && showing === 'events' && !root.hidden) showOwner(ownerView); }); }
        else showOwner(ownerView);
    }

    // ------------------------------------------------------------ refresh while open
    let timers = [];
    function start() {
        stop();
        loadPresence();
        loadNumbers();
        loadGlobe();
        timers = [setInterval(loadPresence, 30000), setInterval(() => { loadNumbers(); loadGlobe(); }, 60000)];
    }
    function stop() {
        timers.forEach(clearInterval);
        timers = [];
    }
    document.addEventListener('visibilitychange', () => {
        if (root.hidden) return;
        if (document.hidden) stop();
        else start();
    });
    root.statsApi = { start, stop, showing: () => showing, navigate: () => revealOwner(true) };
    return root.statsApi;
}
