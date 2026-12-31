import { coinCount, landing, LIMIT, playSequence, sequence, squareBeats } from '../lib/round-end.mjs';
import { PRIZE } from '../lib/prize.mjs';
import { count } from '../lib/tongue.mjs';
import { burst, warmCoins } from './prize-coins.js';
import { buzz, sfx } from './sfx.js';

export { burst };

const pictures = new Map();
const medals = [PRIZE['medal-1'], PRIZE['medal-2'], PRIZE['medal-3']];
export function warmEnd(full) {
    warmCoins();
    warm(medals.map(art => art.small));
    if (full) {
        warm([PRIZE.level.full]);
        warmMedals();
    }
}

export function warmMedals() {
    warm(medals.map(art => art.full));
}

function warm(sources) {
    for (const src of sources) {
        if (pictures.has(src)) continue;
        const image = new Image();
        image.src = src;
        pictures.set(src, image);
    }
}

export function medalEffects() {
    const animations = new Set();
    function animate(element, frames, duration, easing = 'ease-out', delay = 0) {
        const animation = element.animate(frames, { duration, easing, delay, fill: 'backwards' });
        animations.add(animation);
        animation.onfinish = () => animations.delete(animation);
    }
    const pop = (el, k, duration) => animate(el, [{ transform: 'scale(1)' },
        { transform: `scale(${k})`, offset: .35 }, { transform: 'scale(1)' }], duration);
    const shake = (el, p) => animate(el, [0, 1, -1, .6, -.5, .2, 0].map(v =>
        ({ transform: `translate(${v * p}px, ${-v * p * .7}px)` })), 300, 'linear');

    function drop(place, medal) {
        if (place.hidden || !place.firstChild) return;
        // In a table the medal stands near the edge: never so big that the screen cuts it off.
        let big = 3.1;
        if (medal) {
            const { left, width } = medal.getBoundingClientRect();
            const middle = left + width / 2;
            big = Math.max(1.4, Math.min(big, 2 * Math.min(middle, innerWidth - middle) / (width || 1)));
        }
        animate(medal || place,
            [{ transform: medal ? `translateY(-60px) scale(${big}) rotate(-16deg)` : 'translateY(-60px)', opacity: 0 },
                { opacity: 1, offset: .5 }, { transform: 'scale(1)' }], 230, 'cubic-bezier(.6, 0, 1, .7)');
    }
    function impact(place, medal) {
        if (medal) {
            sfx.slam();
            buzz([45, 30, 60]);
            shake(place, 8);
            animate(medal, [{ transform: 'scale(1.16, .84)' }, { transform: 'scale(.95, 1.06)', offset: .4 }, { transform: 'scale(1)' }], 300);
            const label = place.querySelector('b');
            if (label) pop(label, 1.35, 260);
        } else sfx.prizeHit();
    }
    function cancel() {
        for (const animation of animations) animation.cancel();
    }
    return { animate, pop, shake, drop, impact, cancel };
}

function reveal(root, score) {
    const $ = selector => root.querySelector(selector);
    const tiles = $('[data-kept]:not([hidden])');
    const squares = [...(tiles || $('[data-strip]')).children];
    const total = $('[data-total]');
    const { animate, pop, shake, drop, impact, cancel } = medalEffects();
    function begin() {
        root.dataset.prize = 'square';
        total.textContent = '0';
        for (const square of squares) square.style[tiles ? 'opacity' : 'background'] = tiles ? '.25' : '#2a2c32';
    }
    function squareAt(index) {
        const square = squares[index];
        square.style.removeProperty(tiles ? 'opacity' : 'background');
        pop(square, tiles ? 1.15 : 1.5, 180);
        total.textContent = Math.round(score * (index + 1) / squares.length);
        if (square.classList.contains('g-extreme')) {
            sfx.prizeHit();
            buzz(18);
            shake(tiles || $('.xd-finish'), 3);
        } else sfx.knock();
        if (index === squares.length - 1) {
            pop(total, 1.22, 240);
            sfx.prizeHit();
            buzz(22);
        }
    }
    function complete() {
        for (const square of squares) square.style.removeProperty(tiles ? 'opacity' : 'background');
        total.textContent = score;
    }
    return { total, animate, pop, shake, begin, squareAt, complete, drop, impact, cancel };
}

// Only a count that actually started can hold back a medal.
export function friendEffect(root, score) {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    if (document.hidden || motion.matches) return;
    const effect = reveal(root, score);
    let waiting, skipped = false;
    function run(beats, tail, show, done) {
        const events = new AbortController();
        let timer;
        const finish = playSequence(beats, beat => {
            if (beat.step !== 'done') {
                // A busy phone can fire the last square late. Give it the full knock.
                if (beat === beats.at(-1)) timer = setTimeout(() => finish(false), tail);
                return show(beat);
            }
            clearTimeout(timer);
            events.abort();
            if (beat.skipped) {
                skipped = true;
                effect.cancel();
            }
            done?.();
        });
        const options = { signal: events.signal, capture: true };
        document.addEventListener('click', finish, options);
        document.addEventListener('visibilitychange', finish, options);
        motion.addEventListener?.('change', finish, options);
    }
    function land(place) {
        const medal = place.querySelector('img');
        if (root.dataset.prize === 'square') {
            waiting = place;
            medal.style.visibility = 'hidden';
            return;
        }
        medal.style.removeProperty('visibility');
        if (skipped || document.hidden || motion.matches) return;
        // On a short screen the row can stand under the edge or behind the dock: just far enough to see the medal land.
        place.scrollIntoView?.({ block: 'nearest' });
        // Start in the same paint that makes the picture visible.
        effect.drop(place, medal);
        const [, impact] = landing(0);
        run([impact], 300, () => effect.impact(place, medal));
    }
    effect.begin();
    run(squareBeats(), 190, ({ index }) => effect.squareAt(index), () => {
        effect.complete();
        root.dataset.prize = 'done';
        if (waiting) land(waiting);
    });
    return land;
}

let turn = 0;

export function roundEnd(root, score, instant) {
    const $ = selector => root.querySelector(selector);
    const { total, animate, pop, shake, begin, squareAt, complete, drop, impact, cancel } = reveal(root, score);
    const place = $('[data-place]');
    const brief = $('[data-no-paid]');
    const bar = $('[data-pay-bar]');
    const badge = $('[data-level-badge]');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const quiet = instant || motion.matches || document.hidden;
    const coins = coinCount(quiet ? 0 : ++turn);
    const beats = sequence(coins);
    const started = performance.now();
    const until = name => started + beats.find(b => b.step === name).at - performance.now();
    const flight = new AbortController();
    const timers = [];
    const watched = new Map();
    const climbed = new Set();
    let payment, stage, revealRows = false, skip, stopped = false;

    // Use actual row positions. The weekly row includes buttons and is taller than its neighbours.
    function rows(list) {
        if (!revealRows || stopped || climbed.has(list) || !('IntersectionObserver' in window)) return;
        watched.get(list)?.disconnect();
        const mine = list.querySelector('.is-me');
        if (!mine?.nextElementSibling) return;
        const observer = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            observer.disconnect();
            if (stopped || document.hidden || motion.matches) return;
            if (!mine.isConnected || climbed.has(list)) return;
            climbed.add(list);
            const row = mine;
            const children = [...list.children];
            const after = children.slice(children.indexOf(row) + 1);
            const distance = list.lastElementChild.getBoundingClientRect().bottom - row.getBoundingClientRect().bottom;
            const shift = row.getBoundingClientRect().top - after[0].getBoundingClientRect().top;
            for (const item of [row, ...after]) animate(item, [
                { transform: `translateY(${item === row ? distance : shift}px)` }, { transform: 'none' }
            ], 340, 'cubic-bezier(.3, 1.5, .5, 1)');
            sfx.knock();
            buzz(12);
            timers.push(setTimeout(() => { if (!stopped && !document.hidden) sfx.prizeHit(); }, 340));
        });
        watched.set(list, observer);
        observer.observe(mine);
    }

    function sum(fraction) {
        if (!payment) return;
        const { coins, had, daily } = payment;
        $('[data-pay-coins]').textContent = count(had + Math.round((coins - had) * fraction));
        if (daily) brief.querySelector('b').textContent = '+' + Math.round(daily * fraction) + ' BP';
    }
    function fly() {
        const duration = until('place') - 160;
        if (!payment || duration <= 0 || !payment.coins) return sum(1);
        const wallet = brief.hidden ? $('.xd-purse') : brief;
        const bounds = place.getBoundingClientRect();
        burst(total, wallet.querySelector('img'), {
            count: coins, duration, signal: flight.signal,
            floor: bounds.height ? bounds.top + bounds.height / 2 + 52 : undefined,
            land(fraction) { sum(fraction); pop(wallet, 1.16, 120); }
        });
        const items = [...$('[data-pay-lines]').children];
        for (const [i, item] of items.entries()) {
            if (payment.had && i < items.length - 1) continue;
            animate(item, [{ transform: 'translateY(-22px) scale(1.7)', opacity: 0 },
                { transform: 'none', opacity: 1 }], 190, 'ease-in', 120 + i * 380);
        }
    }
    function climb() {
        if (!payment?.after) return;
        const { before, after } = payment;
        const fraction = state => Number.isFinite(state.xpToNext) ? Math.min(1, state.xp / state.xpToNext) : 1;
        const gained = after.level > before.level;
        const goal = gained ? 1 : fraction(after);
        const fill = value => bar.style.setProperty('--full', value);
        const left = $('[data-pay-left]');
        function tick(value) {
            fill(value);
            if (Number.isFinite(before.xpToNext)) {
                left.textContent = `${count(Math.round(value * before.xpToNext))} / ${count(before.xpToNext)} XP`;
            }
            sfx.grain();
            if (value < goal) timers.push(setTimeout(() => tick(Math.min(goal, value + .04)), 26));
            else if (gained) {
                pop(badge, 1.42, 300);
                sfx.slam();
                buzz([30, 30, 50]);
                shake(bar.parentElement, 5);
                // Keep the completed level's numbers until its full bar gives way to the new one.
                timers.push(setTimeout(() => {
                    payment.label(after);
                    fill(fraction(after));
                }, 420));
            } else payment.label(after);
        }
        tick(fraction(before));
    }

    function show({ step, index, skipped }) {
        stage = root.dataset.prize = step;
        const medal = place.querySelector('img');
        if (step === 'square') {
            squareAt(index);
        } else if (step === 'coins') fly();
        else if (step === 'place') {
            flight.abort();
            sum(1);
            drop(place, medal);
        } else if (step === 'impact' && !place.hidden && place.firstChild) {
            impact(place, medal);
        } else if (step === 'rows') {
            revealRows = true;
            rows($('[data-best-rows]'));
            rows($('[data-week-place] ol'));
            const tag = $('[data-pay-part="number"]');
            if (!tag.hidden) {
                sfx.crit();
                animate(tag.firstElementChild, [{ transform: 'scale(3.4) rotate(-16deg)', opacity: 0 },
                    { transform: 'scale(.94) rotate(3deg)', opacity: 1, offset: .7 }, { transform: 'none' }], 340, 'ease-in');
                animate(tag.lastElementChild, [{ opacity: 0 }, { opacity: 1 }], 260, 'ease-out', 120);
            }
        } else if (step === 'level') climb();
        else if (step === 'done') {
            document.removeEventListener('click', skip, true);
            flight.abort();
            for (const timer of timers) clearTimeout(timer);
            complete();
            sum(1);
            if (payment?.after) {
                payment.label(payment.after);
                bar.style.setProperty('--full', payment.full);
            }
            if (skipped) stop();
        }
    }
    function stop() {
        stopped = true;
        for (const observer of watched.values()) observer.disconnect();
        for (const timer of timers) clearTimeout(timer);
        cancel();
        document.removeEventListener('visibilitychange', stop);
        motion.removeEventListener?.('change', stop);
        skip?.();
    }
    if (!quiet) {
        warmCoins();
        begin();
        skip = () => finish();
        document.addEventListener('click', skip, true);
        document.addEventListener('visibilitychange', stop);
        motion.addEventListener?.('change', stop);
    }
    const finish = playSequence(beats, show, quiet);
    return {
        stop, rows,
        pay(data) {
            if (payment || stopped || performance.now() - started >= LIMIT || !['square', 'coins'].includes(root.dataset.prize)) return;
            payment = { ...data, full: bar.style.getPropertyValue('--full') };
            sum(0);
            if (data.before) {
                payment.label(data.before);
                bar.style.setProperty('--full', Math.min(1, data.before.xp / data.before.xpToNext) || 0);
            }
            if (stage === 'coins') fly();
        }
    };
}
