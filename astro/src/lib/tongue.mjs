// You vs. your chat (/vs-chat), a viewer's phone (/join) and the seven fights of the day (/extreme-diff) in other languages.
// English stands in the code itself: say('Next round') looks the line up in data/tongues/<language>.json, and comes back as
// it is while none is loaded.
// scripts/tongue.js picks the language. test/tongues.test.js checks that every language has every line and every animal.
import { weight } from './extreme-diff.mjs';
import { untilNext } from './extreme-diff-day.mjs';
import { opensAgain } from './room.mjs';

export const TONGUES = Object.freeze({ en: 'English', de: 'Deutsch', es: 'Español', fr: 'Français', it: 'Italiano', pl: 'Polski', pt: 'Português', ru: 'Русский', ja: '日本語' });

// The first language we speak: the link's, the one chosen here before, then the browser's in their order.
export const tongueFor = (...wanted) => wanted.flat().map((tag) => String(tag || '').toLowerCase().split('-')[0]).find((tag) => Object.hasOwn(TONGUES, tag)) || 'en';

const ENGLISH = { code: 'en', lines: {}, names: {}, general: {} };
let spoken = ENGLISH;
let locals = new Map(); // an animal's English name -> its name here
const upper = (name) => name[0].toLocaleUpperCase(spoken.code) + name.slice(1);
export const tongue = () => spoken.code;
export function speak(code = 'en', file = {}) {
    spoken = code === 'en' ? ENGLISH : { ...ENGLISH, ...file, code };
    locals = new Map();
}

// One of something: "1 day", "1 Tag". Polish, Russian and Japanese word their lines so that any number fits.
const ONE = { en: [[/\b1 (point|vote|viewer|second|day|player)s\b/, '1 $1'], [/^1 people are/, '1 person is'], [/^1 people (on the site )?have/, (_, where = '') => `1 person ${where}has`], [/\b1 people\b/, '1 person']],
    de: [[/\b1 (Tag|Punkt)en?\b/, '1 $1']],
    es: [[/\b1 días (seguid|jugad)os/, '1 día $1o'], [/\b1 días/, '1 día'], [/\b1 puntos/, '1 punto']],
    fr: [[/\b1 jours joués/, '1 jour joué'], [/\b1 (jour|point)s/, '1 $1']],
    it: [[/\b1 giorni giocati/, '1 giorno giocato'], [/\b1 giorni/, '1 giorno'], [/\b1 punti/, '1 punto']],
    pt: [[/\b1 dias (seguid|jogad)os/, '1 dia $1o'], [/\b1 dias/, '1 dia'], [/\b1 pontos/, '1 ponto']] };
// A line in this language, with its {gaps} filled in.
export function say(line, values = {}) {
    const said = (Object.hasOwn(spoken.lines, line) ? spoken.lines[line] : line).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
    return (ONE[spoken.code] || []).reduce((line, [from, to]) => line.replace(from, to), said);
}
export const speaks = (line) => Object.hasOwn(spoken.lines, line);

// The animals with their names in this language. `en` keeps the English one.
export function named(roster) {
    if (spoken.code === 'en') return roster;
    const ours = roster.map((animal) => {
        if (animal.f && animal.en) return animal;
        return { ...animal, en: animal.n, n: upper(spoken.names[animal.s]?.name || animal.n) };
    });
    // The room also calls somebody just "Wolf" (CALLED in lib/room.mjs).
    locals = new Map([...Object.entries(spoken.general).map(([word, { name }]) => [word[0].toUpperCase() + word.slice(1), upper(name)]), ...ours.map(({ en, n }) => [en, n])]);
    return ours;
}
export const localName = (english) => locals.get(english) || '';
// The room calls its phones "Moose 42" (edge/rooms.mjs). On a screen that is "Elch 42".
export function guest(name) {
    const [, animal, number] = /^(.+) (\d+)$/.exec(name) || [];
    return locals.has(animal) ? `${locals.get(animal)} ${number}` : name;
}
// "a gray wolf", "an ibex". Elsewhere a line is built so that the bare name fits.
export function one(name, tag = '') {
    const word = tag ? `<${tag}>${name}</${tag}>` : name;
    return spoken.code === 'en' ? `${/^(?!eu)[aeiou]/i.test(name) ? 'an' : 'a'} ${word}` : word;
}
// Pounds in English, kilos everywhere else.
export function heavy(kg) {
    if (spoken.code === 'en') return weight(kg);
    const [number, unit, digits] = kg >= 10 ? [kg, 'kilogram', 0] : kg >= 1 ? [kg, 'kilogram', 1] : [Math.max(1, kg * 1000), 'gram', 0];
    return number.toLocaleString(spoken.code, { style: 'unit', unit, maximumFractionDigits: digits });
}
// 1,250 in English, 1.250 in German.
const numberLocale = () => spoken.code === 'ar' ? 'ar-u-nu-latn' : spoken.code;
export const count = (value) => Number(value || 0).toLocaleString(spoken.code === 'en' ? 'en-US' : numberLocale());
// How long until the next seven fights: "5h 12m", "5 Std., 12 Min.".
export function until(now) {
    const short = untilNext(now);
    if (spoken.code === 'en') return short;
    const [, hours, minutes] = /^(?:(\d+)h )?(\d+)m$/.exec(short);
    return [[hours, 'hour'], [minutes, 'minute']].filter(([value]) => value).map(([value, unit]) => Number(value).toLocaleString(numberLocale(), { style: 'unit', unit, unitDisplay: 'short' })).join(' ');
}
// When Cloudflare's free share of the day is back: "tomorrow at 6:00 PM", "Donnerstag, 01:00".
export function whenBack(now = new Date()) {
    if (spoken.code === 'en') return opensAgain(now);
    const then = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    return new Intl.DateTimeFormat(numberLocale(), { weekday: 'long', hour: 'numeric', minute: '2-digit' }).format(then);
}
