// What the screens of Rare Spawn share: the names, the photos, and the card whose number climbs from common to legendary.
// rare-spawn.js is somebody alone, rare-chat.js a stream, join-rare.js a viewer's phone.
import { KINDS } from '../lib/rare.mjs';
import { still } from './extreme-diff-show.js';
import { sfx } from './sfx.js';

export const file = (name) => fetch(`/data/rare/${name}.json`).then((response) => { if (!response.ok) throw new Error(response.status); return response.json(); });
const files = new Map();
// The names that start like this, asked for as soon as somebody types. Two letters no animal starts with have no file.
// folder: 'names' in English, 'de/names' in German.
export const namesIn = (folder) => (start) => {
    const at = `${folder}/${start}`;
    if (!files.has(at)) {
        const controller = new AbortController();
        const load = fetch(`/data/rare/${at}.json`, { signal: controller.signal }).then((response) => {
            // Without a file it's 429 on a day with too many questions. A file that is there never answers that.
            if (response.status === 404 || response.status === 429) return { animals: [], names: [] };
            if (!response.ok) throw new Error(response.status);
            return response.json();
        });
        // Bound the whole read, including a body that stalls after the headers. The caller owns retries.
        let timer;
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => {
                reject(new Error('Name lookup timed out'));
                controller.abort();
            }, 4000);
        });
        files.set(at, Promise.race([load, timeout]).finally(() => clearTimeout(timer))
            .catch((error) => { files.delete(at); throw error; }));
    }
    return files.get(at);
};
export const names = namesIn('names');
export const photo = (id) => `/images/rare/${id}.webp`;
export const small = (id) => `/images/rare/s/${id}.webp`;
// What somebody sees of their answer: "アメフクラガエル" and under it "（フクラガエル）" when they typed another of its names.
// An animal our book doesn't have stands there as it was typed, with its Latin name below: "ウンボニア" and "（Umbonia）".
export const shown = ({ name, said, latin }) => (said ? `${said}\n（${name}）` : latin ? `${name}\n（${latin}）` : name);
// The name on the card. A long word makes itself smaller before it runs into its points: "Metriacanthosaurus".
export const write = (node, name) => {
    node.textContent = name;
    // Kana can wrap between characters. Allow two full-width rows on the narrow signs. Two names keep a row each.
    const rows = name.split('\n');
    const long = /[ا-ي]/.test(name) ? Math.max(...name.split(' ').map(word => word.length), Math.ceil(name.length / 2)) : rows[1] ? Math.max(...rows.map(row => row.length / (/[a-z]/.test(row) ? 1.7 : 1))) : /[ぁ-ヿ一-龯]/u.test(name) ? Math.ceil(name.length / 2) : Math.max(...name.split(/[ -]/).map(word => word.length));
    node.style.setProperty('--long', long);
};
export const again = (element, name) => { element.classList.remove(name); void element.offsetWidth; element.classList.add(name); };

// The number runs up and slows down at the end. At every new kind the whole card changes color and takes a hit, each one harder.
// alive(): false once something else is on the card. nameOf: what a kind is called in another language.
export function climb({ card, number, kind, steps = KINDS, unit = '', nameOf = (id) => steps.find((one) => one.id === id).name }, points, alive = () => true, pace = 1) {
    let stage = -1;
    const paint = (now) => {
        const next = steps.filter(step => step.from <= now).length - 1;
        number.textContent = `+${now}${unit}`;
        if (next === stage) return;
        stage = next;
        card.className = card.className.replace(/ ?rs-(common|uncommon|rare|epic|legendary)/g, '');
        card.classList.add(`rs-${KINDS[next].id}`);
        kind.textContent = nameOf(KINDS[next].id);
        [sfx.select, sfx.countdown, sfx.hit, sfx.crit, sfx.ko][next]();
        if (next) again(card, 'step');
    };
    if (still || !points) { paint(points); return Promise.resolve(); }
    const length = (450 + points * 14) * pace;
    const start = performance.now();
    return new Promise((resolve) => {
        const step = (time) => {
            if (!alive()) { resolve(); return; }
            const part = Math.min(1, Math.max(0, time - start) / length);
            paint(Math.round(points * (1 - (1 - part) ** 2)));
            if (part < 1) requestAnimationFrame(step); else resolve();
        };
        requestAnimationFrame(step);
    });
}
