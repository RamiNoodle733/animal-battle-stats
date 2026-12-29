import { PRIZE } from '../lib/prize.mjs';
import { coinCount, flightTime, frameBudget } from '../lib/round-end.mjs';
import { sfx } from './sfx.js';

let pictures, stop, turn = 0;
export function warmCoins() {
    pictures ||= ['coin', 'coin-turned', 'coin-side'].map(name => {
        const image = new Image();
        image.src = PRIZE[name].small;
        return image;
    });
}

function draw(g, coin) {
    const cos = Math.cos(coin.a);
    const face = Math.abs(cos);
    const image = pictures[face > .85 ? 0 : face > .4 ? 1 : 2];
    if (!image.naturalWidth) return;
    const width = 34 * image.naturalWidth / image.naturalHeight;
    g.save();
    g.translate(coin.x, coin.y);
    if (cos * Math.sin(coin.a) < 0) g.scale(-1, 1);
    g.drawImage(image, -width / 2, -17, width, 34);
    g.restore();
}

function move(c, dt, width, target) {
    c.t += dt;
    if (c.t < 0) return;
    if (c.t < c.go) {
        c.vy += 1900 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        if (c.y > c.floor && c.vy > 0) {
            c.y = c.floor;
            if (c.vy > 160) sfx.drop();
            c.vy *= -.46;
            c.vx *= .7;
            c.spin *= .55;
        }
        if (c.x < 18 || c.x > width - 18) {
            c.vx *= -.6;
            c.x = Math.max(18, Math.min(width - 18, c.x));
        }
    } else {
        if (!c.from) { c.from = [c.x, c.y]; c.spin = 16; }
        const p = Math.min(1, (c.t - c.go) / .34);
        c.x = c.from[0] + (target.x - c.from[0]) * p * p - Math.sin(p * Math.PI) * 46;
        c.y = c.from[1] + (target.y - c.from[1]) * p * p;
        c.done = p >= 1;
    }
    c.a += c.spin * dt;
}

const box = el => el.getBoundingClientRect?.() || el;
const center = rect => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
const visible = rect => rect.width && rect.bottom > 0 && rect.top < innerHeight;

// One temporary, viewport-sized surface. Callers own the money, including the final
// value if a tap, navigation, or another award interrupts this decoration.
export function burst(from, to, { count = coinCount(++turn), duration = flightTime(count), floor, land, signal } = {}) {
    stop?.();
    if (!from || !to || signal?.aborted || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = document.createElement('canvas');
    const g = canvas.getContext('2d');
    if (!g) return;
    warmCoins();
    const width = innerWidth;
    const k = Math.min(2, devicePixelRatio || 1);
    canvas.width = width * k;
    canvas.height = innerHeight * k;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.className = 'prize-coins';
    g.setTransform(k, 0, 0, k, 0, 0);
    const start = center(box(from));
    const x = Math.min(width - 18, Math.max(18, start.x));
    const y = Math.min(innerHeight - 52, Math.max(18, start.y));
    const ground = Math.min(innerHeight - 18, floor ?? y + 142);
    const coins = Array.from({ length: count }, (_, i) => ({
        x, y, floor: ground - Math.random() * 26, vx: 40 + Math.random() * 330 - 60,
        vy: -420 - Math.random() * 330, a: Math.random() * 6, spin: 9 + Math.random() * 9,
        t: -i * .028, go: 1.05 + i * .062
    }));
    // A modal sits above the whole document, including a canvas on the body.
    (document.querySelector('dialog[open].prestige') || document.body).append(canvas);
    const began = performance.now();
    const rate = flightTime(count) / duration;
    let frames = 0, sampled = false, landed = 0, last = began, request;
    function clear() {
        cancelAnimationFrame(request);
        canvas.remove();
        document.removeEventListener('visibilitychange', clear);
        signal?.removeEventListener('abort', clear);
        stop = null;
    }
    function frame(now) {
        if (document.hidden || to.isConnected === false || (to.getClientRects && !to.getClientRects().length)) return clear();
        const elapsed = now - began;
        if (!sampled && elapsed >= 300) {
            coins.length = frameBudget(count, frames + 1, elapsed);
            sampled = true;
        }
        frames++;
        const rect = box(to);
        const target = center(visible(rect) ? rect : box(document.querySelector('[data-wallet], [data-rewards-btn]') || to));
        let time = Math.min(duration, Math.max(0, now - last)) * rate / 1000;
        last = now;
        g.clearRect(0, 0, width, innerHeight);
        while (time > 0) {
            for (const coin of coins) {
                if (coin.done) continue;
                move(coin, Math.min(.012, time), width, target);
                if (coin.done) {
                    sfx.pebble();
                    land?.(++landed / coins.length);
                }
            }
            time -= .012;
        }
        for (const coin of coins) if (!coin.done && coin.t >= 0) draw(g, coin);
        if (coins.every(c => c.done)) clear();
        else request = requestAnimationFrame(frame);
    }
    stop = clear;
    document.addEventListener('visibilitychange', clear);
    signal?.addEventListener('abort', clear, { once: true });
    request = requestAnimationFrame(frame);
}
