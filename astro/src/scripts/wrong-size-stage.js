import { unitPair } from '../lib/unit-text.mjs';
// A reusable pair of cutouts. show() sets the scene, change() follows a new target, answer() lands at true size.
// Pointer events, scores and the order of the photos belong to the caller.
import { besideFor, THINGS } from '../lib/line-up.mjs';
import { photoPlace, picture } from '../lib/size-html.mjs';
import { fit } from '../lib/wrong-size-fit.mjs';
import { heft, still, thud } from './animal-arrives.js';
import { sizeGround } from './size-ground.js';

export function makeStage(box, translate) {
    const get = (name) => box.querySelector(`[data-${name}]`);
    const floor = get('floor'), ref = get('reference'), animal = get('animal'), ghost = get('ghost');
    const leftTag = get('ref-tag'), rightTag = get('animal-tag');
    const ground = sizeGround(box);
    let width = floor.clientWidth, height = floor.clientHeight;
    let one, beside, factor, target, guess = 0, frame = 0, last = 0, landing;
    const observer = new ResizeObserver(([entry]) => {
        ({ width, height } = entry.contentRect);
        if (one) paint();
    });
    observer.observe(floor);

    // Rasterize each cutout at a useful resolution once. During a gesture only transforms change.
    function prepare(node, item, src) {
        const unit = 512 / Math.max(item.w, item.h);
        node.style.width = item.w * unit + 'px';
        node.style.height = item.h * unit + 'px';
        node.firstElementChild.style.transform = item.person || item.left ? '' : 'scaleX(-1)';
        const image = node.querySelector('img');
        image.style.cssText = item.person ? '' : photoPlace(item);
        image.src = src;
    }
    function place(node, item, x, scale) {
        node.style.transform = `translate3d(${x - item.w * scale / 2}px,0,0) scale(${scale * Math.max(item.w, item.h) / 512})`;
    }
    function paint() {
        const { x, right, scale } = fit(width, height, beside, one, factor, guess);
        place(ref, beside, x, scale);
        place(animal, one, right, scale * factor);
        if (guess) place(ghost, one, right, scale * guess);
        // Keep the names readable even when one of the photos is just a speck.
        const tag = Math.min(width * .46, 180);
        const a = Math.max(tag / 2, Math.min(x, (width - tag) / 2));
        const b = Math.min(width - tag / 2, Math.max(right, a + tag));
        leftTag.style.transform = `translateX(${a - tag / 2}px)`;
        rightTag.style.transform = `translateX(${b - tag / 2}px)`;
    }
    function schedule() {
        if (!frame) frame = requestAnimationFrame(move);
    }
    function move(now) {
        frame = 0;
        if (landing) {
            const t = still.matches ? 1 : Math.min(1, Math.max(0, now - landing.start) / 700);
            factor = guess ** ((1 - t) ** 2);
            paint();
            if (t < 1) return schedule();
            const { done } = landing;
            landing = null;
            thud(heft(one.kg), floor);
            done();
            return;
        }
        const dt = last ? now - last : 16;
        last = now;
        const difference = Math.log(target / factor);
        factor = still.matches || Math.abs(difference) < .0005 ? target : factor * Math.exp(difference * (1 - Math.exp(-dt / 32)));
        paint();
        if (factor !== target) schedule();
        else last = 0;
    }

    function show(item, at, reference = besideFor([item])) {
        cancelAnimationFrame(frame);
        frame = last = guess = 0;
        landing?.done();
        landing = null;
        one = item;
        beside = reference;
        target = factor = at;
        ghost.hidden = true;
        box.toggleAttribute('data-sea', one.at === 'water');
        animal.toggleAttribute('data-land', one.at === 'land');
        prepare(ref, beside, THINGS[beside.thing] || '/images/human/human.svg');
        prepare(animal, one, picture(one, one.widths.at(-1)));
        if (one.ground) animal.dataset.ground = one.ground;
        else delete animal.dataset.ground;
        ground();
        get('ref-name').textContent = translate ? translate(beside.name) : beside.name;
        const [metric, imperial] = beside.row[0] || beside.row[1];
        if (translate) get('units').textContent = beside.thing ? metric.replace(' ', '') : '175cm';
        else get('units').innerHTML = unitPair({ metric, imperial }, 'slash');
        rightTag.textContent = one.name;
        paint();
    }
    function change(to) {
        target = Math.max(1 / 40, Math.min(40, to));
        schedule();
        return target;
    }
    function answer() {
        guess = factor = target;
        prepare(ghost, one, animal.querySelector('img').getAttribute('src'));
        ghost.hidden = false;
        paint();
        return new Promise((done) => {
            landing = { start: performance.now(), done };
            schedule();
        });
    }
    return { show, change, answer };
}
