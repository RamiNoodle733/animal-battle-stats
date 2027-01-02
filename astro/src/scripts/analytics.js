import { countedAs, FRIENDS, linked, ONCE, quickStep } from '../lib/counted.mjs';

// Product outcomes only: never send account names, emails, messages or tokens to GA.
const site = /(^|\.)animalbattlestats\.com$/;
const preview = document.documentElement?.hasAttribute('data-preview');
export const live = !preview && site.test(location.hostname) && !navigator.webdriver;
const pagePath = location.pathname.replace(/\/for\/[^/]+\/?$/, '').replace(/^\/(profile|beat|league)\/.*/, '/$1');
const sent = new Set();

// Mark the first page even if it isn't a game. Keep only the entry codes for the visit.
if (live) {
    try {
        if (!sessionStorage.getItem('abs:entry')) {
            const friend = FRIENDS.test(location.pathname + location.search + (location.hash || '')) && linked(location.pathname);
            const came = friend ? 'got_' + friend : '';
            sessionStorage.setItem('abs:entry', came || '-');
            if (came) navigator.sendBeacon?.('/api/tally', came);
            const entry = document.querySelector('[data-game-rate], [data-game-animal]')?.dataset;
            const code = entry?.gameRate || entry?.gameAnimal;
            const page = document.querySelector('[data-arrival]')?.dataset?.arrival;
            if ((code || page) && !(document.referrer && site.test(new URL(document.referrer).hostname))) {
                const name = code ? countedAs('came_' + code) : 'came_' + page;
                const today = new Date().toDateString();
                if (name && localStorage.getItem(name) !== today) {
                    localStorage.setItem(name, today);
                    sessionStorage.setItem('abs:entry', (came + ' ' + name).trim());
                    navigator.sendBeacon?.('/api/tally', name);
                    if (entry?.gameAnimal) visitStep('animal');
                }
            }
        }
    } catch { /* No reliable visit or day without storage. */ }
}

export function visitStep(step) {
    if (!live) return;
    try {
        for (const entry of (sessionStorage.getItem('abs:entry') || '').split(' ')) {
            const name = countedAs(entry + '_' + step);
            if (!name || sessionStorage.getItem(name)) continue;
            sessionStorage.setItem(name, '1');
            navigator.sendBeacon?.('/api/tally', name);
        }
    } catch { /* Storage is blocked. */ }
}

export function measure(name, parameters = {}, said = '') {
    if (preview) return;
    // Every way to an account comes past here. Its first score asks for the daily reminder (firstReminder in lib/reminder.mjs).
    if (name === 'sign_up') try { localStorage.setItem('abs:new', Date.now()); } catch { /* storage is blocked */ }
    if (name.endsWith('_finish') && countedAs(name, parameters)) {
        const back = () => quickStep(window.ABS_USER, 'back', measure);
        if (window.ABS_USER) back();
        else if (!window.ABS_AUTH) document.addEventListener('abs:user', back, { once: true });
    }
    if (!live) return;
    const own = countedAs(name, parameters);
    const once = name === 'remind_seen' ? own : name;
    if (sent.has(once)) return;
    // One Ton says ton_friend_start as soon as a friend's link is open.
    if ((name.endsWith('_start') && name !== 'ton_friend_start') || name === 'own_play' || name === 'matchup_play') visitStep('play');
    if (ONCE.has(name) || ['offer_view', 'offer_click', 'offer_close', 'sign_up'].includes(name)) sent.add(once);
    window.gtag?.('event', name, parameters);
    // The sampled answers travel with the finish, outside Google's parameters.
    if (own) navigator.sendBeacon?.('/api/tally', said && /^(?:rare_finish_(?:ja|ar)|(?:ja|ar)_beat_finish)$/.test(own) ? own + ' ' + said : own);
    const out = name === 'share' && linked(location.pathname, parameters.content_type);
    if (out) navigator.sendBeacon?.('/api/tally', 'sent_' + out);
}

document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href]');
    if (!link) return;
    if (link.matches('[data-vs-band]')) measure('vs_band');
    let url;
    try { url = new URL(link.href); } catch { return; }
    const socials = { 'youtube.com': 'youtube', 'www.youtube.com': 'youtube', 'www.tiktok.com': 'tiktok', 'www.instagram.com': 'instagram', 'www.facebook.com': 'facebook', 'x.com': 'x', 'www.linkedin.com': 'linkedin', 'discord.gg': 'discord', 'www.reddit.com': 'reddit', 'github.com': 'github' };
    if (socials[url.hostname]) measure('social_click', { social_platform: socials[url.hostname], page_path: pagePath });
    if (url.hostname === 'www.roblox.com' && url.pathname.startsWith('/games/')) {
        // Count the click once. This cannot tell us whether the player joined Roblox.
        const { robloxPlace, robloxGame } = link.dataset || {};
        measure('roblox_play_click', { page_path: pagePath, entry_point: robloxPlace || 'other', ...(robloxGame && { game: robloxGame }) });
    }
    if (url.origin === location.origin && ['/roblox', '/roblox-games'].includes(url.pathname)) measure('roblox_interest', { page_path: pagePath, entry_point: link.dataset.robloxPlace || 'other' });
    if (url.origin === location.origin && link.dataset.discovery === 'collection' && /^[a-z0-9-]{1,80}$/.test(link.dataset.animalSlug || '')) {
        measure('collection_interest', { animal_slug: link.dataset.animalSlug, page_path: pagePath });
    }
});

const params = new URLSearchParams(location.search);
if (['login', 'sign_up'].includes(params.get('auth_event')) && ['google', 'github', 'roblox'].includes(params.get('auth_method'))) {
    measure(params.get('auth_event'), { method: params.get('auth_method') });
    params.delete('auth_event'); params.delete('auth_method');
    history.replaceState(null, '', location.pathname + (params.size ? `?${params}` : '') + location.hash);
}

// Slow taps on real devices. Search Console reports that phones wait too long after a tap
// (Interaction to Next Paint over 500 ms) but not which tap, so each page view reports its
// slowest one when it took 200 ms or more: the kind of page, the kind of element (tag and first
// class, never its text), and where the time went. Nothing about the person.
if (live && window.PerformanceObserver?.supportedEntryTypes?.includes('event')) {
    let worst = null;
    new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
            if (!entry.interactionId || (worst && entry.duration <= worst.duration)) continue;
            const element = entry.target?.closest?.('a, button, input, [role], [data-pick]') || entry.target;
            worst = {
                duration: entry.duration,
                wait: Math.round(entry.processingStart - entry.startTime),
                work: Math.round(entry.processingEnd - entry.processingStart),
                what: element ? `${element.tagName.toLowerCase()}${element.classList?.[0] ? `.${element.classList[0]}` : ''}` : 'unknown'
            };
        }
    }).observe({ type: 'event', durationThreshold: 200, buffered: true });
    const kind = pagePath.replace(/^\/(stats|compare|rankings|tier-list|shows)\/.+$/, '/$1/*');
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'hidden' || !worst) return;
        measure('slow_tap', { page_kind: kind, tapped: worst.what, tap_ms: worst.duration, wait_ms: worst.wait, work_ms: worst.work });
        worst = null;
    });
}

// Track only outcomes confirmed by the server, with fixed categories and no
// claim keys, player names, profile paths or user-written text.
document.addEventListener('abs:reward', ({ detail }) => {
    if (!detail?.awarded || detail.duplicate) return;
    // `first`: this account's first Extreme Diff, most often from a guest who has just signed up.
    if (detail.action === 'extreme_diff') {
        const { played, streak } = detail.economy.extreme;
        measure('extreme_diff_saved', { first: played === detail.days.length ? 1 : 0, streak });
    }
    if (detail.action === 'matchup_call') measure('matchup_call', { correct: detail.call?.correct ? 1 : 0 });
    if (detail.leveledUp && Number.isInteger(detail.newLevel)) measure('level_up', { level: detail.newLevel });
    if (detail.login?.step) measure('daily_reward_claim', { day: Number(detail.login.step) });
});
