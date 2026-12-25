// The picture of the Animal Ladder: every animal lands next to the one it beat, all of them to one scale, and the camera moves
// back as they get bigger. Places along the ground are in centimetres; on every step each animal gets its place on the screen
// from one camera, so only transforms move.
import { photoPlace, picture } from '../lib/size-html.mjs';
import { heft, thud } from './animal-arrives.js';
import { sfx } from './sfx.js';

const EASE = 'cubic-bezier(.22, .9, .3, 1)';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function makeLadderStage(box, { still = false } = {}) {
    const layer = box.querySelector('[data-climbers]');
    const words = box.querySelector('[data-tags]');
    let row = []; // { one, node, tag, x }, from the first to the last
    let riding = null;

    const room = () => {
        const { clientWidth: wide, clientHeight: tall } = box, style = getComputedStyle(box);
        return { wide, ground: tall - parseFloat(style.getPropertyValue('--foot')), top: parseFloat(style.getPropertyValue('--head')) };
    };
    // How the last one and the one it beat fill the picture: `scale` in pixels per centimetre, `from` the left edge in centimetres.
    function camera(count = row.length) {
        const { wide, ground, top } = room(), last = row[count - 1], before = row[count - 2] || last;
        const right = last.x + last.one.w, long = Math.max(right, before.x + before.one.w) - Math.min(before.x, last.x);
        const high = Math.max(last.one.h, before.one.h);
        const alone = count === 1;
        const scale = Math.min((wide * (alone ? 0.52 : 0.88)) / long, ((ground - top) * (alone ? 0.86 : 0.97)) / high);
        const from = alone ? before.x + long / 2 - wide / 2 / scale : right - (wide * 0.95) / scale;
        return { scale, from, wide, ground };
    }
    const at = ({ x, base }, { scale, from, ground }) => `translate3d(${((x - from) * scale).toFixed(2)}px, ${ground.toFixed(2)}px, 0) scale(${(scale / base).toFixed(5)})`;

    function add(one, fresh = false) {
        const before = row.at(-1), gap = before ? 0.05 * (before.one.w + one.w) : 0;
        const item = { one, x: before ? before.x + before.one.w + gap : 0 };
        row.push(item);
        item.base = camera().scale;
        const need = one.w * item.base * one.img[2] * Math.min(2, devicePixelRatio || 1);
        const node = document.createElement('div');
        node.className = 'ld-one';
        node.dataset.climber = one.s;
        node.style.cssText = `width:${(one.w * item.base).toFixed(2)}px;height:${(one.h * item.base).toFixed(2)}px`;
        node.innerHTML = `<span class="ld-move"><span class="ld-in"${one.left ? '' : ' data-turned'}><img src="${picture(one, one.widths.find((width) => width >= need * 0.9) || one.widths.at(-1))}" alt="" decoding="async" style="${photoPlace(one)}"></span></span>`;
        layer.append(node);
        const tag = document.createElement('p');
        tag.className = 'ld-tag';
        tag.innerHTML = '<b></b>';
        tag.firstChild.textContent = one.name;
        if (fresh) tag.dataset.fresh = '';
        words.append(tag);
        return Object.assign(item, { node, tag });
    }

    // Everybody to the place the camera gives them.
    function settle({ ms = 460 } = {}) {
        const view = camera(), shown = row.slice(-2);
        for (const item of row) {
            const to = at(item, view), was = item.at;
            item.at = to;
            item.node.style.transform = to;
            const tall = item.one.h * view.scale, right = (item.x + item.one.w - view.from) * view.scale;
            item.node.classList.toggle('is-off', !shown.includes(item) && (tall < 1.2 || right < -4));
            if (was && was !== to && ms && !still) item.node.animate([{ transform: was }, { transform: to }], { duration: ms, easing: EASE });
            item.tag.classList.toggle('is-on', shown.includes(item));
        }
        // The names stand under their animals, and never on each other.
        const places = shown.filter(({ tag }) => tag.classList.contains('is-on')).map((item) => {
            const half = item.tag.offsetWidth / 2 + 4, middle = (item.x + item.one.w / 2 - view.from) * view.scale;
            return { item, half, x: Math.min(view.wide - half, Math.max(half, middle)) };
        });
        if (places.length > 1) places[0].x = Math.max(places[0].half, Math.min(places[0].x, places[1].x - places[1].half - places[0].half - 6));
        for (const { item, x } of places) {
            const was = item.seat;
            item.seat = `translate(${(x).toFixed(1)}px, ${view.ground.toFixed(1)}px)`;
            item.tag.style.transform = item.seat;
            if (was && ms && !still) item.tag.animate([{ transform: was }, { transform: item.seat }], { duration: ms, easing: EASE });
        }
        return view;
    }

    // The whole ladder once more, from the first animal to the last: the camera moves back past every one of them.
    // tell(step): how many are in the picture by now.
    function ride(tell) {
        if (still || row.length < 3) return settle({ ms: 0 });
        const ms = Math.min(7000, 420 * row.length), views = row.map((_, index) => camera(index + 1)), mine = (riding = { tell });
        const times = views.map((_, index) => index / (views.length - 1));
        for (const item of row) {
            item.node.classList.remove('is-off');
            const frames = [];
            views.forEach((view, index) => {
                // Between two animals the picture shrinks evenly, so the eye sees one steady ride.
                const next = views[index + 1];
                for (const part of next ? [0, 0.25, 0.5, 0.75] : [0]) {
                    const scale = next ? view.scale * (next.scale / view.scale) ** part : view.scale;
                    const share = next && Math.abs(next.scale - view.scale) > 1e-9 ? (1 / scale - 1 / view.scale) / (1 / next.scale - 1 / view.scale) : part;
                    const from = next ? view.from + (next.from - view.from) * share : view.from;
                    frames.push({ transform: at(item, { scale, from, ground: view.ground }), offset: times[index] + (next ? part / (views.length - 1) : 0) });
                }
            });
            item.node.getAnimations().forEach((old) => old.cancel());
            item.node.animate(frames, { duration: ms, easing: 'linear' });
            item.tag.classList.remove('is-on');
        }
        const began = performance.now();
        const count = () => {
            if (riding !== mine) return;
            const step = Math.min(row.length - 1, Math.floor(((performance.now() - began) / ms) * (row.length - 1)));
            tell(step);
            if (performance.now() - began < ms) return requestAnimationFrame(count);
            riding = null;
            settle({ ms: 0 });
        };
        count();
    }

    return {
        get size() { return row.length; },
        clear() { row = []; riding = null; layer.replaceChildren(); words.replaceChildren(); },
        // The picture has another size now, also in the middle of the ride: then that starts again.
        resized() { if (!row.length) return; if (riding) ride(riding.tell); else settle({ ms: 0 }); },
        first(one) { add(one); settle({ ms: 0 }); },
        // It lands on the spot, as heavily as it is, and the one before takes the hit.
        async climb(one, { sound = true, fresh = false } = {}) {
            const before = row.at(-1), item = add(one, fresh);
            row.at(-3)?.tag.classList.remove('is-on');
            settle();
            const weight = heft(one.kg), inside = item.node.firstElementChild;
            if (still) { if (sound) sfx.hit(); return; }
            const from = one.at === 'water' ? 'translate(46%, 4%) rotate(4deg)' : one.at === 'air' ? 'translate(40%, -60%) rotate(8deg)' : 'translate(10%, -74%) rotate(5deg)';
            item.node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 90 });
            inside.animate([{ transform: from }, { transform: 'none', easing: 'ease-out' }, { transform: `scale(${1 + 0.05 * weight}, ${1 - 0.09 * weight})`, offset: 0.84 }, { transform: 'none' }], { duration: 270, easing: 'cubic-bezier(.5, .1, .9, .6)' });
            item.tag.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: 170, fill: 'backwards' });
            await wait(200);
            if (sound) { sfx.hit(); if (weight > 0.6) thud(weight, box); }
            before.node.firstElementChild.animate([{ transform: 'none', filter: 'brightness(1)' }, { transform: 'translateX(-9%) rotate(-7deg)', filter: 'brightness(1.7)', offset: 0.3 }, { transform: 'none', filter: 'brightness(1)' }], { duration: 300, easing: 'ease-out' });
        },
        // One that doesn't beat the last: it comes, gets hit and flies off again.
        async bounce(one, { sound = true } = {}) {
            const last = row.at(-1), { scale, from, ground, wide } = camera();
            const [w, h] = [one.w * scale, one.h * scale], shrink = Math.min(1, (wide * 0.4) / w, (ground * 0.8) / h);
            const node = document.createElement('div');
            node.className = 'ld-one ld-guest';
            node.style.cssText = `width:${(w * shrink).toFixed(1)}px;height:${Math.max(h * shrink, 14).toFixed(1)}px;transform:translate3d(${((last.x - from) * scale - w * shrink * 0.35).toFixed(1)}px, ${ground}px, 0)`;
            node.innerHTML = `<span class="ld-move"><span class="ld-in"${one.left ? ' data-turned' : ''}><img src="${picture(one, one.widths[0])}" alt="" style="${photoPlace(one)}"></span></span>`;
            layer.append(node);
            if (sound) sfx.lose();
            if (!still) {
                last.node.firstElementChild.animate([{ transform: 'none' }, { transform: 'translateX(-6%) rotate(-3deg)', offset: 0.35 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
                await node.animate([{ translate: '-70% 0', opacity: 0 }, { translate: '0 0', opacity: 1, offset: 0.28 }, { translate: '0 0', opacity: 1, offset: 0.4 }, { translate: '-160% -90%', rotate: '-70deg', opacity: 0 }], { duration: 620, easing: 'ease-in-out' }).finished.catch(() => {});
            }
            node.remove();
        },
        settle,
        ride
    };
}
