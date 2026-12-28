// "Remind me every day" on Extreme Diff's score screen: a notification every day at the time they just played (edge/remind.mjs).
// A browser that has none gets one entry in the player's own calendar. An iPhone, an iPad and a Mac open a calendar file, which
// edge/worker.mjs answers with. Everywhere else a file only lands among the downloads, so Google Calendar's own link fills the
// entry in there.
const LINES = Object.freeze({
    en: '7 new fights. Winning is easy. Barely winning isn’t.',
    de: '7 neue Kämpfe. Gewinnen ist leicht. Ganz knapp gewinnen nicht.',
    es: '7 peleas nuevas. Ganar es fácil. Ganar por los pelos, no.',
    fr: '7 nouveaux combats. Gagner, c’est facile. Gagner de justesse, non.',
    it: '7 nuovi scontri. Vincere è facile. Vincere per un pelo, no.',
    pl: '7 nowych walk. Wygrać jest łatwo. Ledwo wygrać już nie.',
    pt: '7 lutas novas. Vencer é fácil. Vencer por um triz, não.',
    ru: '7 новых боёв. Победить легко. Победить еле-еле сложнее.',
    ja: '新しい7バトル。勝つのは簡単。ギリギリで勝つのは難しい。'
});
// What a notification says instead: how many days in a row it has been, or that it is the last one for now.
const RUN = Object.freeze({
    en: '{n} days in a row. 7 new fights are up.',
    de: '{n} Tage in Folge. 7 neue Kämpfe sind da.',
    es: '{n} días seguidos. Ya hay 7 peleas nuevas.',
    fr: '{n} jours d’affilée. 7 nouveaux combats t’attendent.',
    it: '{n} giorni di fila. Ci sono 7 nuovi scontri.',
    pl: '{n} dni z rzędu. Czeka 7 nowych walk.',
    pt: '{n} dias seguidos. Tem 7 lutas novas.',
    ru: 'Дней подряд: {n}. Уже есть 7 новых боёв.',
    ja: '{n}日連続。新しい7バトルが来てるよ。'
});
const LAST = Object.freeze({
    en: 'Last reminder. Play once and they start again.',
    de: 'Letzte Erinnerung. Spiel einmal, dann geht es weiter.',
    es: 'Último aviso. Juega una vez y volverán.',
    fr: 'Dernier rappel. Joue une fois et ils reprennent.',
    it: 'Ultimo promemoria. Gioca una volta e ripartono.',
    pl: 'Ostatnie przypomnienie. Zagraj raz, a wrócą.',
    pt: 'Último lembrete. Jogue uma vez e eles voltam.',
    ru: 'Последнее напоминание. Сыграй один раз, и они вернутся.',
    ja: 'これが最後のお知らせ。一度遊べば、また届くよ。'
});
// English takes turns.
const TURNS = Object.freeze([
    LINES.en,
    'Seven new fights are ready. One Ton has new opponents too.',
    'today’s seven are up. sending the lion is not a strategy.',
    '7 new ones. strong enough to win, weak enough to sweat.',
    'new day, same rule: win, but barely.',
    'today’s seven are up. nobody respects a landslide.'
]);
const TITLE = 'Extreme Diff';
export const FILE = '/api/extreme-diff.ics';
const DAY = 24 * 60 * 60 * 1000;
export const known = (code) => (Object.hasOwn(LINES, code) ? code : 'en');

// The first score after somebody made an account here asks, once. The mark comes from measure('sign_up') in scripts/analytics.js,
// so a score never waits for the account. Without storage the ordinary layout stays.
export function firstReminder(kept, available, now = Date.now(), storage) {
    if (kept.at || kept.used || kept.day != null || !available) return false;
    try {
        storage ||= globalThis.localStorage;
        const made = Number(storage.getItem('abs:new'));
        storage.removeItem('abs:new');
        return made > 0 && now - made < DAY;
    } catch { return false; }
}

// After this many without a game they stop, until the next finished day (edge/remind.mjs).
export const ENOUGH = 5;
export function reminderWords({ lang, last, streak, unanswered }, day) {
    const code = known(lang);
    const body = unanswered >= ENOUGH - 1 ? LAST[code]
        : last === day - 1 && streak > 1 ? RUN[code].replace('{n}', streak)
        : code === 'en' ? TURNS[day % TURNS.length] : LINES[code];
    return { title: TITLE, body, url: `/extreme-diff?from=reminder${code === 'en' ? '' : `&lang=${code}`}` };
}
// The time on their own clock it comes at: the half hour they just played, or four in the afternoon for somebody up at night.
export function reminderTime(now) {
    const at = new Date(now);
    const hour = at.getHours();
    return hour < 8 || hour > 22 ? '16:00' : `${String(hour).padStart(2, '0')}:${at.getMinutes() < 30 ? '00' : '30'}`;
}
export function nextTime(time, now) {
    const at = new Date(now);
    at.setHours(...time.split(':').map(Number), 0, 0);
    if (at <= now) at.setDate(at.getDate() + 1);
    return at.getTime();
}
// scripts/extreme-diff-remind.js counts who comes from the entry, and takes the end off the address again.
const game = (code) => `https://animalbattlestats.com/extreme-diff?from=calendar${code === 'en' ? '' : `&lang=${code}`}`;

// Tomorrow at this half hour, the way a calendar writes the time on the wall: 20261225T193000. It has no time zone, so it
// stays half past seven wherever the phone goes. The new fights come once a day, so there are always some by then.
export function sameTimeTomorrow(now) {
    const at = new Date(now);
    at.setDate(at.getDate() + 1);
    const two = (number) => String(number).padStart(2, '0');
    return `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}T${two(at.getHours())}${at.getMinutes() < 30 ? '00' : '30'}00`;
}
const fiveMinutesOn = (start) => `${start.slice(0, 12)}500`;

const opensFiles = (agent) => /iPhone|iPad|iPod|Macintosh/.test(agent);
export function reminderLink(agent, now, language) {
    const code = known(language);
    const start = sameTimeTomorrow(now);
    if (opensFiles(agent)) return `${FILE}?at=${start}&lang=${code}`;
    const entry = { action: 'TEMPLATE', text: TITLE, dates: `${start}/${fiveMinutesOn(start)}`, details: `${LINES[code]}\n${game(code)}`, recur: 'RRULE:FREQ=DAILY', crm: 'AVAILABLE' }; // still free at that time
    return `https://calendar.google.com/calendar/render?${new globalThis.URLSearchParams(entry)}`;
}

// A line of the file is 75 bytes at most, and goes on in the next one behind a space (RFC 5545, 3.1).
function folded(line) {
    const bytes = new globalThis.TextEncoder();
    let out = '';
    let size = 0;
    for (const letter of line) {
        const more = bytes.encode(letter).length;
        if (size + more > 75) { out += '\r\n '; size = 1; }
        out += letter;
        size += more;
    }
    return out;
}
const plain = (text) => text.replace(/[\\;,]/g, '\\$&');

// The file itself. Only the time and the language come from the address, never any words. Null when the time is no time, or
// isn't around now. The entry always has the same name inside, so a second tap moves it instead of adding another.
export function calendarFile(start, language, now) {
    const [, year, month, day] = /^(\d{4})(\d\d)(\d\d)T(?:[01]\d|2[0-3])[03]000$/.exec(start || '') || [];
    const date = new Date(Date.UTC(year, month - 1, day));
    if (!year || date.getUTCDate() !== Number(day) || Math.abs(date - now) > 3 * DAY) return null;
    const code = known(language);
    return `${[
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Animal Battle Stats//Extreme Diff//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
        'BEGIN:VEVENT', 'UID:extreme-diff-every-day@animalbattlestats.com', `DTSTAMP:${new Date(now).toISOString().replace(/[-:]|\.\d+/g, '')}`,
        `DTSTART:${start}`, `DTEND:${fiveMinutesOn(start)}`, 'RRULE:FREQ=DAILY',
        `SUMMARY:${TITLE}`, `DESCRIPTION:${plain(LINES[code])}`, `URL:${game(code)}`, 'TRANSP:TRANSPARENT',
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${TITLE}`, 'TRIGGER:PT0S', 'END:VALARM',
        'END:VEVENT', 'END:VCALENDAR'
    ].map(folded).join('\r\n')}\r\n`;
}
