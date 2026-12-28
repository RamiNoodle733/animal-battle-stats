import { live } from './analytics.js';

const store = 'abs-missed';
let day;
const names = new Set();

// Only the book's own key reaches here. Remember it on this page even if storage fails.
export function countMiss(key) {
    if (!live || !/^[a-z0-9]{2,50}$/.test(key)) return;
    const today = new Date().toDateString();
    if (day !== today) {
        day = today;
        names.clear();
    }
    try {
        const saved = JSON.parse(localStorage.getItem(store));
        if (saved?.day === day && Array.isArray(saved.names)) {
            for (const name of saved.names) names.add(name);
        }
    } catch { /* Storage is blocked or unreadable. */ }
    if (names.has(key) || names.size >= 20) return;
    names.add(key);
    try {
        localStorage.setItem(store, JSON.stringify({ day, names: [...names] }));
    } catch { /* This page still remembers. */ }
    navigator.sendBeacon?.('/api/tally', 'miss_' + key);
}
