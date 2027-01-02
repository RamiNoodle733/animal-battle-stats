import map from '../../../images/road/road.json' with { type: 'json' };
import { say } from './tongue.mjs';
import { SIZE } from './rare.mjs';

export const MILES = SIZE * 100;
export { milesOf, stepOf, STEPS } from './rare-scale.mjs';
export const lands = ['farm', 'forest', 'savanna', 'jungle', 'nowhere'];
export const zone = (miles) => Math.min(lands.length - 1, Math.floor(miles / (MILES / lands.length)));
export function destination(miles, share = false) {
    const place = zone(miles);
    if (!place) return say(share ? 'I’m still on the farm.' : 'You’re still on the farm.');
    return say(share ? 'I made it to the {place}.' : 'You made it to the {place}.', { place: say(place === 4 ? 'middle of nowhere' : lands[place]) });
}

// The next thing to reach, for the end of a trip.
export function onward(miles) {
    const place = zone(miles) + 1;
    const left = (place < lands.length ? place * MILES / lands.length : MILES) - miles;
    const goal = place < 4 ? lands[place] : place === 4 ? 'middle of nowhere' : 'end of the road';
    return left > 0 ? say('{left} more {unit} to the {goal}.', { left, unit: say(left === 1 ? 'mile' : 'miles'), goal: say(goal) }) : '';
}

const clamp = (low, value, high) => Math.max(low, Math.min(value, high));
const mix = (a, b, t) => a + (b - a) * t;
const path = map.path;
const distance = [0];
const heading = path.map(([x, up], i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(i + 1, path.length - 1)];
    if (i) distance.push(distance[i - 1] + Math.hypot(x - a[0], up - a[1]));
    return Math.atan2(b[0] - a[0], b[1] - a[1]);
});

// The margin at either end is measured along the bends too. Interpolate heading through each bend.
export function atMile(miles) {
    const length = distance.at(-1) * (.1 + .8 * clamp(0, miles, MILES) / MILES);
    let a = 0, b = distance.length - 1;
    while (b - a > 1) {
        const i = (a + b) >> 1;
        if (distance[i] > length) b = i; else a = i;
    }
    const part = (length - distance[a]) / (distance[b] - distance[a]);
    return { x: mix(path[a][0], path[b][0], part), up: mix(path[a][1], path[b][1], part), angle: mix(heading[a], heading[b], part) };
}

// Dimensions are the space left under the header, above the keyboard or dock.
export function frame(width, height) {
    const split = width >= 540 && height < width * .74;
    const span = split ? Math.round(width * .55) : width;
    const center = width - span / 2;
    // The moving view is shorter than two full tiles, so it intersects at most three.
    const scale = Math.max(height / (2 * map.tiles[0][2] - 2), span / 970);
    // heading: room above the better answers for the words that say so
    return { width, height, split, span, center, scale, heading: !split && height >= 560, signWidth: Math.min(129, Math.floor(span * (height < 410 ? .22 : .234))) };
}

// The jeep and signs live in the same coordinate system as the tiles. Only the camera moves.
export function camera(size, miles, phase, lift = 0, ahead = miles, launch = 0) {
    const { height, center, split } = size;
    const point = atMile(miles);
    const stop = split ? .53 : height < 450 ? .39 : .51;
    const waiting = split ? .61 : .77;
    const high = split ? .75 : height < 450 ? .48 : .595;
    const follow = mix(mix(stop, high, lift), waiting, launch);
    const focus = phase === 'start' ? .51 : phase === 'ask' ? waiting : follow;
    const headroom = height < 410 ? 56 : size.heading ? 98 : 80;
    const room = (height * high - headroom) / Math.max(1, atMile(ahead).up - point.up);
    const scale = mix(size.scale, clamp(height / map.height, room, size.scale * .93), lift);
    const y = clamp(height - point.up * scale, height * focus, (map.height - point.up) * scale);
    const left = center - map.width * scale / 2;
    const bottom = y + point.up * scale;
    const x = left + point.x * scale;
    const tiles = [];
    for (let i = 0; i < map.tiles.length; i++) {
        const [, foot, tall] = map.tiles[i];
        if (foot * scale < bottom && (foot + tall) * scale > bottom - height) tiles.push(i);
    }
    // At altitude the strip already made for the recap fills the distant, shaded part below the jeep.
    return { x, y, left, bottom, scale, angle: point.angle, tiles: tiles.slice(-3), overview: tiles.length > 3, jeep: map.road * .62 * scale };
}

// Find the outside of the entire bend under a sign, not just the width at its centre.
// The signs keep their screen size as the camera rises.
export function roadside(size, miles, index, scale = size.scale, up = atMile(miles).up) {
    const { span, signWidth } = size;
    const { angle } = atMile(miles);
    const radius = map.road / 2 + 14;
    const half = 51 / scale;
    // A hairpin can occupy *both* sides of a horizontal slice. Move the label along
    // the outward normal until it clears the bend. Its tick still uses the exact mile.
    const sides = index % 2 ? [1, -1] : [-1, 1];
    const limit = (span / 2 - signWidth - 4) / scale;
    for (let shift = 0; shift < map.width; shift += 16) {
        for (const side of sides) {
            const at = up - side * Math.sign(angle || 1) * shift;
            let edge = -Infinity;
            let low = 0, high = path.length;
            while (low < high) {
                const middle = (low + high) >> 1;
                if (path[middle][1] < at - half - radius) low = middle + 1; else high = middle;
            }
            for (let i = low; i < path.length && path[i][1] <= at + half + radius; i++) {
                const [px, py] = path[i];
                const dy = Math.max(0, Math.abs(py - at) - half);
                if (dy >= radius) continue;
                edge = Math.max(edge, side * (px - map.width / 2) + Math.sqrt(radius * radius - dy * dy));
            }
            if (Number.isFinite(edge) && edge <= limit) return { edge: map.width / 2 + side * edge, up: at, side };
        }
    }
    return null; // temporarily no room, e.g. a collapsed viewport during rotation
}

// Lay out the nearest alternatives first. Keep text apart even where the road doubles back.
export function lookout(size, miles, markers) {
    const c = camera(size, miles, 'show', 1, markers.at(-1));
    const gap = size.height < 410 ? 88 : 104;
    const previous = [Infinity, Infinity];
    const top = size.heading ? 94 : 52;
    return markers.map((mile, i) => {
        const y = c.bottom - c.scale * atMile(mile).up;
        for (const bank of [i % 2, 1 - i % 2]) {
            const target = Math.min(previous[bank] - gap, Math.max(y, top + (i === 0 && markers.length === 3 ? gap : 0)));
            if (target < top - 2) continue;
            const post = roadside(size, mile, bank, c.scale, (c.bottom - target) / c.scale);
            if (!post) continue;
            const at = c.bottom - post.up * c.scale;
            const side = post.side === 1 ? 1 : 0;
            if (at < top - 3 || previous[side] - at < gap - 1) continue;
            previous[side] = at;
            return post;
        }
        return null;
    });
}

// Keep repeated stops (including several timeouts at the same mile) readable on alternate banks.
export function itinerary(picks, width, height) {
    let miles = 0;
    const route = picks.map((pick) => atMile(miles += pick?.points || 0));
    const from = atMile(0).up, to = route.at(-1).up;
    const pad = Math.min(30, height / 9);
    const scale = (height - 2 * pad) / Math.max(1100, to - from);
    const start = height / 2 + (to - from) * scale / 2;
    const gap = Math.min(60, (height - 2 * pad) / 3);
    const last = [height + gap, height + gap];
    const stops = route.map(({ x, up }, i) => {
        const lane = i % 2;
        const target = start - (up - from) * scale;
        const remaining = Math.floor((route.length - i - 1) / 2);
        const y = clamp(pad + remaining * gap, target, Math.min(height - pad, last[lane] - gap));
        last[lane] = y;
        return { x: (x / map.width - .5) * width, y, target };
    });
    // Two stops close together stay on their own side of the road, so no picture covers the other one's name.
    const beside = (i) => [i - 1, i, i + 1].filter((j) => stops[j] && Math.abs(stops[j].y - stops[i].y) < 44).map((j) => stops[j].x);
    const clear = stops.map((stop, i) => ({ ...stop, x: Math[i % 2 ? 'min' : 'max'](...beside(i)) }));
    return { stops: clear, tall: map.height * scale, top: start - (map.height - from) * scale };
}
