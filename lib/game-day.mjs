export const DAY = 86400000;
const FIRST = Date.UTC(2026, 11, 22);

export const FIRST_DAY = FIRST / DAY;
export const offsetOf = value => (typeof value === 'number' || typeof value === 'string') && /^-?\d{1,3}$/.test(String(value)) && +value >= -840 && +value <= 720 ? +value : 0;
export const utcDay = now => Math.floor((now - FIRST) / DAY);
export const latestDay = now => utcDay(+now + 14 * 3600000);
export const dateAt = (now, offset) => utcDay(now - offset * 60000);
export const startAt = (day, offset) => FIRST + day * DAY + offset * 60000;

// Optional device zone for requests and reminders spanning a clock change.
export function zoneOffset(zone) {
    if (!zone || zone.length >= 80) return;
    try {
        const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' });
        return ms => {
            const name = format.formatToParts(ms).find(p => p.type === 'timeZoneName').value;
            return name === 'GMT' ? 0 : (name[3] === '+' ? -1 : 1) * (Number(name.slice(4, 6)) * 60 + Number(name.slice(7)));
        };
    } catch { /* unsupported time zone */ }
}

// No host time zone in builds, jobs or workers. Node supplies a request-local
// clock. Browser dates use the device's rules at the instant in question.
const device = typeof window !== 'undefined' && typeof document !== 'undefined';
let clock = () => null;
export function setClock(read) { clock = read; }
export const calendarDay = now => dateAt(now, device ? new Date(now).getTimezoneOffset() : clock()?.at?.(now) ?? clock()?.offset ?? 0);
export function dayStart(day) {
    if (device) return +new Date(2026, 11, 22 + day);
    const request = clock();
    const start = startAt(day, request?.offset || 0);
    return request?.at ? startAt(day, request.at(start)) : start;
}

// True once a request knows the furthest day its account has reached.
export const dayKnown = () => clock()?.floor !== undefined;

export function forward(day, saved, now) {
    const utc = utcDay(now);
    return Math.max(utc - 2, Math.min(utc + 1, Math.max(day, Number.isSafeInteger(saved) ? saved : day)));
}

let serverTime, seen;
export function syncClock(date, floor) {
    if (floor == null) return;
    seen = Number(floor);
    const ms = Date.parse(date);
    if (Number.isFinite(ms)) serverTime = ms - globalThis.performance.now();
}

export function dayNumber(now = Date.now()) {
    const day = calendarDay(now);
    const request = clock();
    if (request) return forward(day, request.floor, now);
    if (!device) return day;
    try {
        const old = globalThis.localStorage.getItem('abs:day');
        const reference = serverTime === undefined ? now : serverTime + globalThis.performance.now();
        const current = forward(Number.isInteger(seen) ? Math.max(seen, day) : day, old === null ? day : Number(old), reference);
        if (String(current) !== old) globalThis.localStorage.setItem('abs:day', String(current));
        return current;
    } catch { return day; }
}

export const dayIndex = (now = Date.now()) => FIRST_DAY + dayNumber(now);
export const dateKey = (day = dayNumber()) => new Date(startAt(day, 0)).toISOString().slice(0, 10);
