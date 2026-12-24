// Which day has which animal on /animal-of-the-day. A day is the date on your own calendar, so it starts at midnight where you
// are. The order stands in data/animal-of-the-day.json: a day that has been never changes, and new animals go to the end.
const DAY = 86_400_000;

export const dayOf = (date) => Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY);
export const dayFrom = (text) => (/^\d{4}-\d\d-\d\d$/.test(text) ? Math.round(Date.parse(text) / DAY) : NaN); // 2026-12-24
export const keyOf = (day) => new Date(day * DAY).toISOString().slice(0, 10);
export const slugOn = ({ first, order }, day) => order[(day - dayFrom(first)) % order.length];

const written = (options) => (day) => new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(day * DAY);
export const longDate = written({ weekday: 'long', month: 'long', day: 'numeric' });
export const pastDate = written({ weekday: 'long', month: 'short', day: 'numeric' }); // stands beside "Go to today’s", also on the narrowest phone
export const shortDate = written({ weekday: 'short', month: 'short', day: 'numeric' });

// How long until the next one: "14 hours", "1 hour", "25 minutes".
export function untilMidnight(now) {
    const minutes = Math.max(1, Math.ceil((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 60_000));
    const [number, word] = minutes > 90 ? [Math.round(minutes / 60), 'hour'] : [minutes, 'minute'];
    return `${number} ${word}${number === 1 ? '' : 's'}`;
}
