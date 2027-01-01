import { CODE, dealer, newCode, shuffled } from './again.mjs';

export const DEALT = 200;
export const FIRST = '5cz7m';
const opening = [['raccoon', 6], ['giraffe', 1 / 4], ['hedgehog', 4], ['capybara', 3.5], ['blue-whale', 1 / 6]];
export const sizeClass = ({ w, h }) => {
    const cm = Math.max(w, h);
    return cm < 40 ? 0 : cm < 100 ? 1 : cm <= 350 ? 2 : 3;
};

// The first 200 stay in file order. Draw without replacement, keeping shuffle order across the four sizes.
export function roundOf(code, list) {
    const deck = list.slice(0, DEALT);
    if (code === FIRST) return opening.map(([s, factor]) => ({ one: deck.find((item) => item.s === s), factor }));
    const left = [1, 1, 2, 1], next = dealer('size-' + code);
    return shuffled(deck, code).filter((one) => {
        const group = sizeClass(one);
        if (!left[group]) return false;
        left[group] -= 1;
        return true;
    })
        .map((one) => ({ one, factor: next() < .5 ? 3 + 3 * next() : 1 / (3 + 4 * next()) }));
}

export function again(previous) {
    let code;
    do code = newCode(); while (code === FIRST || code === previous);
    return code;
}

const challenge = new RegExp(`^#beat-(\\d{1,3})-(${CODE})$`);
export function friend(hash) {
    const [, points, code] = challenge.exec(hash) || [];
    return code && Number(points) <= 500 ? { code, points: Number(points) } : null;
}

// "an African elephant", "a polar bear"
const places = /\b(african|american|arctic|asian|bactrian|bengal|cape|caucasian|galapagos|german|greenland|kangal|kodiak|komodo|maine|nile|siberian|syrian|tasmanian|tibetan)\b/g;
export const spoken = (name) => name.toLowerCase().replace(places, (word) => word[0].toUpperCase() + word.slice(1));

export const ratio = (factor) => Math.max(factor, 1 / factor);
const marks = [[1.05, 100], [1.25, 84], [1.5, 68], [2, 42], [3, 10], [3.3, 0]];
export function points(factor) {
    const r = ratio(factor);
    if (r <= 1.05) return 100;
    for (let i = 1; i < marks.length; i += 1) {
        const [to, end] = marks[i], [from, start] = marks[i - 1];
        if (r <= to) return Math.round(start + (end - start) * Math.log(r / from) / Math.log(to / from));
    }
    return 0;
}

// Use the published measurement, never the bounding box of the cutout. A wingspan isn't a length.
const known = new Set(`hedgehog capybara blue-whale african-elephant giraffe african-lion
great-white-shark gorilla zebra polar-bear rabbit cheetah hippopotamus grizzly-bear red-fox
kangaroo leopard rhinoceros wild-horse goldfish bengal-tiger raccoon syrian-hamster
ostrich bald-eagle bottlenose-dolphin nile-crocodile humpback-whale hummingbird lobster walrus
chameleon red-panda goose peacock black-bear seal bullfrog whale-shark sperm-whale dragonfly`.split(/\s+/));
const person = { s: 'person', noun: 'a person', kind: 'tall', cm: 175 };
export function comparison(one, factor, list) {
    if (Math.abs(factor - 1) <= .25 || !['tall', 'long'].includes(one.kind)) return null;
    const cm = one.cm * factor;
    let best = null, distance = Infinity;
    for (const other of [...list.filter(({ s }) => known.has(s)), person]) {
        if (other.s === one.s || other.kind !== one.kind) continue;
        if (other === person && (cm < 160 || cm > 185)) continue;
        const difference = Math.abs(cm - other.cm);
        if (difference <= .08 * other.cm && difference < distance) {
            best = other;
            distance = difference;
        }
    }
    return best;
}

export function result(one, factor, list, describe) {
    const like = comparison(one, factor, list);
    if (describe) return { one, factor, score: points(factor), ...describe(one, factor, like) };
    const phrase = like ? `as ${one.kind} as ${like.noun}.` : 'this big.';
    return { one, factor, score: points(factor), line: like ? `You made it ${phrase}` : '', caption: `made ${one.noun} ${phrase}` };
}

const lines = [
    'the scale has left the chat', 'somebody check the ruler', 'that would explain a lot',
    'seemed right at the time', 'close if you squint', 'okay now we’re getting somewhere',
    'the ruler can stay', 'pretty good for eyeballing it', 'wait how did you do that', 'who needs a ruler'
];
export const verdict = (score) => lines[Math.min(9, Math.floor(score / 50))];
