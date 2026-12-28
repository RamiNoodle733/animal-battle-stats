// The daily reminder of Extreme Diff (edge/remind.mjs). A browser only gets this file when somebody taps "Remind me every day".
// The page leaves the day of a locked guess, without the guess itself.
self.addEventListener('install', () => self.skipWaiting());
async function reminder({ title, body, url }) {
    try {
        const cache = await caches.open('abs-next');
        const note = await (await cache.match('/next-day'))?.json();
        const today = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000 - Date.UTC(2026, 11, 22)) / 86400000);
        if (note?.day === today) {
            const words = await (await cache.match('/next-words'))?.json();
            title = words?.title || 'Were you right?';
            body = words?.body || 'The hidden animal is out, and 7 new fights are waiting.';
        }
    } catch { /* use the original reminder */ }
    return self.registration.showNotification(title, {
        body, data: { url }, tag: 'extreme-diff', renotify: true,
        icon: '/images/branding/abs-satin-v1/icon-192.png'
    });
}
self.addEventListener('push', (event) => {
    event.waitUntil(reminder(event.data.json()));
});
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    event.waitUntil(self.clients.openWindow(event.notification.data.url));
});
