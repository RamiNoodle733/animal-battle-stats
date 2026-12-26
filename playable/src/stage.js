// Who stands where in the arena, and a whole fight from the first hit to the stamp. The moves are the site's own
// (astro/src/scripts/extreme-diff-show.js); this follows scripts/extreme-diff.js, whose own copy also knows days and accounts.
import { LABELS, blows } from '../../astro/src/lib/extreme-diff.mjs';
import { REGULARS, shout } from '../../astro/src/lib/extreme-diff-comments.mjs';
import { heavy, say } from '../../astro/src/lib/tongue.mjs';
import { makeShow, drawName, still } from '../../astro/src/scripts/extreme-diff-show.js';
import { sfx } from '../../astro/src/scripts/sfx.js';
import { artVars } from './site.js';

const FACES = { hit: ['😱', '😬', '👀', '🔥'], hush: ['😨', '👀'], end: ['🔥', '🔥', '😱', '👏'], stomp: ['💀', '😭', '🥱'], none: ['🦗', '👀'] };

export function makeStage(root, animals) {
    const $ = (selector) => root.querySelector(selector);
    const show = makeShow(root);
    const seats = Object.keys(REGULARS).filter((slug) => animals().has(slug)).sort(() => Math.random() - 0.5).slice(0, 14);

    // A pause that a tap on the arena cuts short, and every pause after it until the next fight.
    let skip = false;
    let hurry = null;
    const wait = (ms) => new Promise((resolve) => {
        if (skip || still) return resolve();
        const timer = setTimeout(done, ms);
        function done() { clearTimeout(timer); hurry = null; resolve(); }
        hurry = done;
    });

    function setFighter(side, animal, maybe = false) {
        const node = show.sides[side];
        const img = node.querySelector('[data-art]');
        node.classList.toggle('maybe', maybe);
        const ask = node.querySelector('.xd-ask');
        if (ask) ask.hidden = Boolean(animal);
        img.hidden = !animal;
        if (animal) {
            if (img.dataset.slug !== animal.s) {
                // The small picture stands in until the big one is here.
                img.dataset.slug = animal.s;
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
            node.querySelector('.xd-body').classList.toggle('mirror', Boolean(animal.left) === (side === 'you'));
        }
        drawName($(`[data-tag="${side}"]`), animal, say('Your animal'), heavy);
    }
    // The heavier animal stands taller, softened so a meerkat facing an elephant can still be seen.
    function setSizes(mine, theirs) {
        const top = Math.max(mine?.w || 0, theirs.w);
        const size = (animal) => Math.max(0.46, Math.min(1, (animal.w / top) ** 0.14)).toFixed(3);
        show.sides.you.style.setProperty('--s', mine ? size(mine) : 1);
        show.sides.them.style.setProperty('--s', size(theirs));
    }

    // Someone in the stands types into the chat. Nobody watches their own fight.
    let shouted = [];
    let lastSeat = null;
    function crowd(beat, count, fighting) {
        if (FACES[beat]) show.react(FACES[beat], beat === 'end' ? 9 : beat === 'stomp' ? 6 : 3);
        for (let i = 0; i < count; i += 1) {
            const open = seats.filter((slug) => slug !== lastSeat && !fighting.includes(slug));
            if (!open.length) return;
            lastSeat = open[Math.floor(Math.random() * open.length)];
            const animal = animals().get(lastSeat);
            let text = shout(beat);
            for (let tries = 0; shouted.includes(text) && tries < 6; tries += 1) text = shout(beat);
            shouted.push(text);
            setTimeout(() => { if (root.dataset.phase === 'fight') show.post({ img: animal.i, name: animal.n, text }); }, still ? 0 : i * 170);
        }
    }

    // Two animals before anything happens. `mine` can still be nobody.
    function faceOff(mine, theirs) {
        skip = false;
        shouted = [];
        show.reset();
        setFighter('them', theirs);
        setFighter('you', mine);
        setSizes(mine, theirs);
        show.health('you', 100);
        show.health('them', 100);
    }

    async function brawl(result, words, fighting) {
        const steps = blows(result, words);
        const tight = result.hp <= 15;
        const rout = result.hp > 70;
        const winner = result.end === 'loss' ? 'them' : 'you';
        const loser = show.other(winner);
        let now = { you: 100, them: 100 };
        sfx.whoosh();
        show.enter('you');
        crowd('start', 1, fighting);
        await wait(rout ? 520 : 460);
        for (const [index, after] of steps.entries()) {
            const last = index === steps.length - 1;
            if (last && tight) {
                // Everything goes quiet before the hit that settles it.
                show.hush(true);
                crowd('hush', 1, fighting);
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
                if (last && tight) show.freeze();
                show.impact(last ? 1.5 : 0.8, rout ? (winner === 'you' ? 68 : 32) : 50);
                for (const side of ['you', 'them']) if (now[side] > after[side]) show.damage(side, now[side] - after[side]);
            }
            show.health('you', after.you);
            show.health('them', after.them);
            now = after;
            if (last) break;
            crowd('hit', tight ? 2 : 1, fighting);
            await wait(tight ? 330 : 360);
        }
        show.hush(false);
        if (result.end === 'draw') {
            for (const side of ['you', 'them']) { show.finish(side, 'fall'); show.emoji(side, '💫', { rise: 30, y: 6 }); }
        } else {
            show.finish(loser, rout ? (winner === 'you' ? 'launch' : 'flat') : 'fall');
            show.won(winner, { tired: tight });
            if (rout && winner === 'you') sfx.fling();
            if (rout) setTimeout(() => show.emoji(winner, '🥱', { rise: 46, duration: 1900, y: -16 }), still ? 0 : 650);
        }
        sfx.ko();
        crowd(rout ? 'stomp' : 'end', rout ? 2 : 3, fighting);
        await wait(rout ? 620 : 380);
    }
    async function nobody(fighting) {
        crowd('none', 3, fighting);
        show.finish('you', 'fall');
        await wait(900);
    }
    // What kind of fight that was, in big letters.
    function announce(result, landed) {
        show.stamp(say(LABELS[result.grade]), result.grade);
        if (landed) show.goal(true);
        if (landed && result.grade === 'extreme') { sfx.win(); show.confetti(70); show.cameras(14); }
        else if (landed) sfx.impact();
        else sfx.lose();
    }

    return { show, setFighter, setSizes, faceOff, brawl, nobody, announce, hurryUp() { skip = true; hurry?.(); } };
}
