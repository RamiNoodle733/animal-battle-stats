// The wheel of /animal-wheel: what the page builds and the script both need (components/AnimalWheel.astro, scripts/animal-wheel.js).
export const MOST = 12; // on the wheel at a time, out of all the animals of the kind
export const OWN_MOST = 24; // on a wheel somebody made

// A slice has the colour of the place its animal gets about in: sand, water or sky. Two shades, so that neighbours differ.
const SHADES = { land: ['#bd8f57', '#a37745'], water: ['#2f86b4', '#266f98'], air: ['#8db0c1', '#789cae'] };
// The first animal stands in the middle of the top.
export function colors(animals) {
    const step = 360 / animals.length;
    return `conic-gradient(from ${-step / 2}deg, ${animals.map(({ at }, i) => `${SHADES[at][i % 2]} ${i * step}deg ${(i + 1) * step - 0.6}deg, #15120f ${(i + 1) * step - 0.6}deg ${(i + 1) * step}deg`).join(', ')})`;
}
// How wide a picture may be, in percent of the wheel: as wide as its slice, but never wider than looks right.
export const sizeOn = (count) => Math.min(30, Math.round(240 / Math.max(count, 1)));

export const mod = (value, by) => ((value % by) + by) % by;
// Which of `count` slices is under the pointer when the wheel has turned this far, clockwise.
export const under = (turned, count) => mod(Math.round(-turned / (360 / count)), count);
// How far it turns from here until slice `pick` is under the pointer: some full turns, and it doesn't stop on a line. `where` is from 0 to 1.
export function goal(turned, pick, count, where, turns = 5) {
    const step = 360 / count;
    return turned + 360 * turns + mod(-pick * step + (where - 0.5) * step * 0.76 - turned, 360);
}

// Who stands on it for the next spin, and whom it picks. Everybody who hasn't had a turn is as likely as the next; when all of them had
// one, they start over. `had` is a list of slugs.
export function deal(pool, had, { most = MOST, keep = false, random = Math.random } = {}) {
    let left = pool.filter(({ s }) => !had.includes(s));
    const over = !left.length;
    if (over) left = [...pool];
    if (!keep) for (let i = left.length - 1; i > 0; i -= 1) {
        const j = Math.floor(random() * (i + 1));
        [left[i], left[j]] = [left[j], left[i]];
    }
    const animals = left.slice(0, most);
    return { animals, pick: Math.floor(random() * animals.length), over };
}

// A wheel somebody made, as the end of its address: #own=african-lion,orca
export const linkOf = (slugs) => `#own=${slugs.join(',')}`;
export function readOwn(hash) {
    const [, list] = /^#own=([a-z0-9,-]+)$/.exec(hash) || [];
    return list ? [...new Set(list.split(',').filter(Boolean))].slice(0, OWN_MOST) : null;
}
