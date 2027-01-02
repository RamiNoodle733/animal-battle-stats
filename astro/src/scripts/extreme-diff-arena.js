// The arena of Extreme Diff for the two pages around the daily game: You vs. your chat (extreme-chat.js) and a
// viewer's phone (join-room.js). Who stands where, how big each one is, and a whole fight from the first hit to the
// stamp. It follows scripts/extreme-diff.js, whose own copy also carries comments, days and rivals.
import facing from '../../../data/art-facing.json';
import { mirrorPhoto } from '../../../lib/extreme-roster.mjs';
import { LABELS, blows } from '../lib/extreme-diff.mjs';
import { heavy, say } from '../lib/tongue.mjs';
import { makeShow, drawName, still } from './extreme-diff-show.js';
import { artVars } from './site.js';
import { sfx } from './sfx.js';

const FACES = { hit: ['😱', '😬', '👀', '🔥'], hush: ['😨', '👀'], end: ['🔥', '🔥', '😱', '👏'], stomp: ['💀', '😭', '🥱'], none: ['🦗', '👀'] };

export function makeArena(root) {
    const $ = (selector) => root.querySelector(selector);
    const show = makeShow(root);
    const crowd = (beat, faces) => show.react(FACES[beat], faces);

    // A pause that a tap on the arena cuts short, and every pause after it, until calm().
    let skip = false;
    let hurry = null;
    const wait = (ms) => new Promise((resolve) => {
        if (skip || still) return resolve();
        const timer = setTimeout(done, ms);
        function done() { clearTimeout(timer); hurry = null; resolve(); }
        hurry = done;
    });
    const calm = () => { skip = false; };
    const hurryUp = () => { skip = true; hurry?.(); };
    $('[data-pit]').addEventListener('click', () => { if (root.dataset.phase === 'fight') hurryUp(); });
    document.addEventListener('keydown', (event) => {
        if (root.dataset.phase !== 'fight' || event.repeat || ![' ', 'Enter', 'Escape'].includes(event.key) || event.target.closest('a, button, input, dialog')) return;
        event.preventDefault();
        hurryUp();
    });

    function setFighter(side, animal, { maybe = false } = {}) {
        const node = show.sides[side];
        const img = node.querySelector('[data-art]');
        node.classList.toggle('maybe', maybe);
        const ask = node.querySelector('.xd-ask');
        if (ask) ask.hidden = Boolean(animal);
        img.hidden = !animal;
        if (animal) {
            if (img.dataset.slug !== animal.s) {
                img.dataset.slug = animal.s;
                if (animal.width && animal.height) {
                    img.width = animal.width;
                    img.height = animal.height;
                }
                img.removeAttribute('src');
                const big = new Image();
                big.src = animal.m;
                if (big.complete) img.src = animal.m;
                else {
                    img.src = animal.i;
                    big.onload = () => { if (img.dataset.slug === animal.s) img.src = animal.m; };
                }
            }
            img.style.cssText = artVars(animal);
            node.querySelector('.xd-body').classList.toggle('mirror', mirrorPhoto(animal, side === 'you', facing.left));
        }
        drawName($(`[data-tag="${side}"]`), animal, '', animal?.size ? () => animal.size : heavy);
    }
    // The heavier animal stands taller, softened so a meerkat facing an elephant can still be seen.
    function setSizes(mine, theirs) {
        const top = Math.max(mine?.w || 0, theirs.w);
        const size = (animal) => Math.max(0.46, Math.min(1, (animal.w / top) ** 0.14));
        show.sides.you.style.setProperty('--s', mine ? size(mine).toFixed(3) : 1);
        show.sides.them.style.setProperty('--s', size(theirs).toFixed(3));
    }
    // Two animals before anything happens. `mine` can still be nobody.
    function faceOff(mine, theirs) {
        show.reset();
        setFighter('them', theirs);
        setFighter('you', mine);
        setSizes(mine, theirs);
        show.health('you', 100);
        show.health('them', 100);
    }

    // The fight itself. The same words give the same blows. `quick`: only that many, the last ones.
    // `hush: false` leaves out the silence before a close one is settled, for many fights in a row.
    async function brawl(result, words, { quick = 0, hush = true } = {}) {
        const steps = blows(result, words).slice(-quick);
        const tight = result.hp <= 15;
        const rout = result.hp > 70;
        const winner = result.end === 'loss' ? 'them' : 'you';
        const loser = show.other(winner);
        let now = { you: 100, them: 100 };
        sfx.whoosh();
        show.enter('you');
        await wait(rout ? 520 : 460);
        for (const [index, after] of steps.entries()) {
            const last = index === steps.length - 1;
            if (last && tight && hush) {
                // Everything goes quiet before the hit that settles it.
                show.hush(true);
                crowd('hush', 3);
                for (let beat = 0; beat < 2; beat += 1) {
                    if (!skip) sfx.heartbeat();
                    await wait(560);
                }
            }
            if (rout) show.charge(winner, { jump: winner === 'them' });
            else { show.lunge('you'); show.lunge('them'); }
            await wait(rout && winner === 'them' ? 440 : 325);
            if (!skip) {
                if (last) sfx.crit(); else sfx.hit();
                if (last && tight && hush) show.freeze();
                show.impact(last ? 1.5 : 0.8, rout ? (winner === 'you' ? 68 : 32) : 50);
                for (const side of ['you', 'them']) if (now[side] > after[side]) show.damage(side, now[side] - after[side]);
            }
            show.health('you', after.you);
            show.health('them', after.them);
            now = after;
            if (last) break;
            crowd('hit', 3);
            await wait(tight ? 330 : 360);
        }
        show.hush(false);
        if (result.end === 'draw') {
            show.finish('you', 'fall');
            show.finish('them', 'fall');
            show.emoji('you', '💫', { rise: 30, y: 6 });
            show.emoji('them', '💫', { rise: 30, y: 6 });
        } else {
            show.finish(loser, rout ? (winner === 'you' ? 'launch' : 'flat') : 'fall');
            show.won(winner, { tired: tight });
            if (rout && winner === 'you') sfx.fling();
            if (rout) setTimeout(() => show.emoji(winner, '🥱', { rise: 46, duration: 1900, y: -16 }), still ? 0 : 650);
            if (winner === 'them') setTimeout(() => show.emoji('you', '🍳', { rise: 130, sway: 14, duration: 2200, size: 2.8 }), 420);
        }
        sfx.ko();
        crowd(rout ? 'stomp' : 'end', rout ? 6 : 9);
        await wait(rout ? 620 : 380);
    }
    // What kind of win that was, in big letters.
    function announce({ grade, end }) {
        show.stamp(say(LABELS[grade]), grade);
        if (grade === 'extreme') {
            show.goal(true);
            sfx.win();
            show.cameras(18);
        } else if (end === 'win') sfx.impact();
        else sfx.lose();
    }

    return { show, crowd, wait, calm, hurryUp, setFighter, setSizes, faceOff, brawl, announce };
}

// The round's clock. It ticks out loud at the end, unless there is nothing left to do (`quiet`).
export function drawClock(node, left, seconds, { quiet = false } = {}) {
    const whole = Math.ceil(left / 1000);
    node.style.setProperty('--left', Math.min(1, left / (seconds * 1000)).toFixed(3));
    node.classList.toggle('low', whole <= 5);
    const number = node.querySelector('b');
    if (number.textContent !== String(whole)) {
        if (!quiet && whole <= 5 && whole > 0) sfx.countdown();
        number.textContent = whole;
    }
}
