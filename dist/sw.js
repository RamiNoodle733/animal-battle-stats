// The daily reminder of Extreme Diff (edge/remind.mjs). A browser only gets this file when somebody taps "Remind me every day".
// It shows what we send and opens the game. It never sees the pages somebody opens, and it keeps nothing.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('push', (event) => {
    const { title, body, url } = event.data.json();
    event.waitUntil(self.registration.showNotification(title, {
        body, data: { url }, tag: 'extreme-diff', renotify: true, // today's takes the place of yesterday's
        icon: '/images/branding/abs-satin-v1/icon-192.png'
    }));
});
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    event.waitUntil(self.clients.openWindow(event.notification.data.url));
});
