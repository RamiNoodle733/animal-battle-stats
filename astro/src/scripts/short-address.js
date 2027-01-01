import { live } from './analytics.js';

// animalbattlestats.com/100men stands on the screen of a live round. Its visits are counted like those of a game's own page:
// once per device and day, and once more when the visit starts a game (visitStep in analytics.js).
if (live && new URLSearchParams(location.search).get('utm_campaign') === '100men') {
    try {
        const name = 'came_100men', today = new Date().toDateString();
        if (localStorage.getItem(name) !== today) {
            localStorage.setItem(name, today);
            sessionStorage.setItem('abs:entry', sessionStorage.getItem('abs:entry') + ' ' + name);
            navigator.sendBeacon?.('/api/tally', name);
        }
    } catch { /* No reliable visit or day without storage. */ }
}
