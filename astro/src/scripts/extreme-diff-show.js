// The show in Extreme Diff: health bars, hits, finishers, the crowd and its live chat. It draws what it
// is told to; scripts/extreme-diff.js decides who fights and lib/extreme-diff.mjs who wins.
import { gradeFor } from '../lib/extreme-diff.mjs';
import { shake } from './sfx.js';

export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const rand = (min, max) => min + Math.random() * (max - min);

// How wide a line gets in the display font, counted in its own letter height. Russian and Japanese borrow wider letters.
const ruler = document.createElement('canvas').getContext('2d');
const FONT = `900 100px ${getComputedStyle(document.documentElement).getPropertyValue('--font-display') || 'sans-serif'}`;
function wide(text) {
    ruler.font = FONT;
    return ruler.measureText(text.toUpperCase()).width / 100 + text.length * 0.015;
}

// An animal's name beside its health bar. --word is its widest word, and the style sheet makes the letters as small as
// that needs, so "Hippopotamus" doesn't run under the label next to it. A long Japanese name breaks, a short one stays whole.
export function drawName(tag, animal, nobody, weight) {
    const name = tag.querySelector('b');
    name.textContent = animal ? animal.n : nobody;
    tag.querySelector('small').textContent = animal ? weight(animal.w) : '';
    tag.classList.toggle('long', name.textContent.length > 15);
    const fit = () => {
        const words = name.textContent;
        const most = /[\u3040-\u30ff\u4e00-\u9fff]/.test(words) ? Math.min(words.length > 8 ? 5.1 : 9, wide(words)) : Math.max(...words.replace(/-/g, '- ').split(' ').map(wide));
        tag.style.setProperty('--word', Math.max(1, most).toFixed(2));
    };
    fit();
    if (!document.fonts.check(FONT, name.textContent)) document.fonts.load(FONT, name.textContent).then(fit, () => {});
}

export function makeShow(root) {
    const $ = (selector) => root.querySelector(selector);
    const pit = $('[data-pit]');
    const stage = $('[data-stage]');
    const fx = $('[data-fx]');
    const chat = $('[data-chat]');
    const speech = $('[data-speech]');
    const sides = { you: $('[data-side="you"]'), them: $('[data-side="them"]') };
    const bars = { you: $('[data-bar="you"]'), them: $('[data-bar="them"]') };
    const bodies = { you: sides.you.querySelector('.xd-body'), them: sides.them.querySelector('.xd-body') };
    const wet = () => root.dataset.arena === 'water';
    const other = (side) => (side === 'you' ? 'them' : 'you');
    // Toward the opponent: right for you, left for them.
    const ahead = (side) => (side === 'you' ? 1 : -1);

    // How far a body travels to reach the middle of the other one.
    function apart() {
        const [a, b] = [sides.you.getBoundingClientRect(), sides.them.getBoundingClientRect()];
        return { gap: Math.max(0, b.left - a.right), width: a.width, centres: (b.left + b.width / 2) - (a.left + a.width / 2) };
    }

    /* ------------------------------------------------------------ health */

    // Your bar wears the colour of the win you'd get by stopping right there.
    function health(side, hp) {
        const bar = bars[side];
        bar.style.setProperty('--hp', (Math.max(0, hp) / 100).toFixed(3));
        $(`[data-hp-${side}]`).textContent = hp;
        if (side === 'you') bar.className = `xd-bar g-${hp > 0 ? gradeFor(hp) : 'loss'}`;
    }
    const goal = (on) => bars.you.classList.toggle('hit', on);

    // A short-lived thing over the arena, placed in percent of it.
    function drop({ x, y, text = '', className = '', css = '' }, frames, options) {
        if (still) return null;
        const node = document.createElement('i');
        node.className = className;
        node.textContent = text;
        node.style.cssText = `left:${x}%;top:${y}%;${css}`;
        fx.append(node);
        node.animate(frames, options).onfinish = () => node.remove();
        return node;
    }
    // The middle of an animal, in percent of the arena.
    function middle(side) {
        const box = pit.getBoundingClientRect();
        const art = sides[side].getBoundingClientRect();
        return { x: ((art.left + art.width / 2 - box.left) / box.width) * 100, y: 62 };
    }
    const emoji = (side, text, { rise = 60, size = 2.4, duration = 1500, sway = 0, y = 0 } = {}) => {
        const at = middle(side);
        drop({ x: at.x, y: at.y + y, text, className: 'xd-emoji', css: `font-size:${size}rem` }, [
            { transform: 'translate(-50%,-50%) scale(.2)', opacity: 0 },
            { transform: `translate(calc(-50% + ${sway}px), calc(-50% - ${rise * 0.35}px)) scale(1.1)`, opacity: 1, offset: 0.25 },
            { transform: `translate(calc(-50% - ${sway}px), calc(-50% - ${rise * 0.7}px)) scale(1)`, opacity: 1, offset: 0.7 },
            { transform: `translate(-50%, calc(-50% - ${rise}px)) scale(1)`, opacity: 0 }
        ], { duration, easing: 'ease-out' });
    };
    function damage(side, amount) {
        const at = middle(side);
        drop({ x: at.x + rand(-5, 5), y: at.y - 14, text: `-${amount}`, className: 'xd-dmg', css: `font-size:${(1.5 + Math.min(1, amount / 70) * 1.5).toFixed(2)}rem` }, [
            { transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 },
            { transform: 'translate(-50%,-90%) scale(1.25)', opacity: 1, offset: 0.18 },
            { transform: 'translate(-50%,-120%) scale(1)', opacity: 1, offset: 0.6 },
            { transform: 'translate(-50%,-210%) scale(.9)', opacity: 0 }
        ], { duration: 950, easing: 'ease-out' });
    }

    /* ------------------------------------------------------------ hits */

    function burst(count, { x = 50, y = 62, colors = ['#e6c08a'], spread = 190, size = 13 } = {}) {
        for (let i = 0; i < count; i += 1) {
            const angle = rand(0, Math.PI * 2);
            const far = rand(0.35, 1) * spread;
            const width = rand(0.4, 1) * size;
            drop({ x, y, className: 'xd-dot', css: `width:${width}px;height:${width}px;background:${colors[i % colors.length]}` }, [
                { transform: 'translate(-50%,-50%)', opacity: 1 },
                { transform: `translate(${Math.cos(angle) * far}px, ${Math.sin(angle) * far * 0.75}px) scale(.2)`, opacity: 0 }
            ], { duration: rand(420, 900), easing: 'cubic-bezier(.1,.7,.3,1)' });
        }
    }
    function impact(strength = 1, x = 50) {
        if (still) return;
        drop({ x, y: 62, className: 'xd-dot', css: 'width:220px;height:220px;margin:-110px;background:radial-gradient(closest-side,#fff,rgba(255,214,90,.85) 35%,transparent)' },
            [{ transform: 'scale(.2)', opacity: 1 }, { transform: `scale(${1.2 + strength * 0.4})`, opacity: 0 }], { duration: 260 });
        burst(Math.round(12 + strength * 8), { x, colors: wet() ? ['#d9ffff', '#8fe9e6'] : ['#e6c08a', '#c08a52'] });
        shake(stage, strength);
    }
    // One stark frame on the hit that ends a close fight.
    function freeze() {
        if (still) return;
        stage.animate([{ filter: 'grayscale(1) contrast(2.6) brightness(1.7)' }, { filter: 'grayscale(1) contrast(2.6) brightness(1.7)' }], { duration: 90 });
    }
    // The arena darkens and leans in before the last hit.
    const hush = (on) => pit.classList.toggle('hush', on && !still);

    function enter(side) {
        if (still) return;
        bodies[side].animate([{ transform: `translateX(${-80 * ahead(side)}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 360, easing: 'cubic-bezier(.2,1.25,.4,1)' });
    }
    // Both meet in the middle, whatever the screen's width. The hit lands 325 ms in.
    function lunge(side) {
        if (still) return;
        const way = ahead(side);
        const { gap, width } = apart();
        bodies[side].animate([
            { transform: 'none', easing: 'ease-out' },
            { transform: `translateX(${-9 * way}%) rotate(${-5 * way}deg)`, offset: 0.3, easing: 'cubic-bezier(.7,0,1,.6)' },
            { transform: `translate(${(gap / 2 + width * 0.24) * way}px, -5%) rotate(${9 * way}deg)`, offset: 0.58, easing: 'ease-out' },
            { transform: 'none' }
        ], { duration: 560 });
    }
    // A mismatch needs one attacker: straight through on a win, or a jump that lands on top.
    function charge(side, { jump = false } = {}) {
        if (still) return;
        const way = ahead(side);
        const { centres } = apart();
        const far = (centres - 20) * way;
        bodies[side].animate(jump ? [
            { transform: 'none', easing: 'ease-out' },
            { transform: `translate(${far * 0.5}px, -46%) rotate(${-8 * way}deg)`, offset: 0.36, easing: 'ease-in' },
            { transform: `translate(${far}px, -8%)`, offset: 0.58 },
            { transform: `translate(${far}px, -8%)`, offset: 0.72, easing: 'ease-in-out' },
            { transform: 'none' }
        ] : [
            { transform: 'none', easing: 'ease-out' },
            { transform: `translateX(${-14 * way}%) rotate(${-6 * way}deg)`, offset: 0.3, easing: 'cubic-bezier(.8,0,1,.5)' },
            { transform: `translate(${far * 0.72}px, -4%) rotate(${10 * way}deg)`, offset: 0.58, easing: 'ease-out' },
            { transform: 'none' }
        ], { duration: jump ? 760 : 560 });
    }

    /* ------------------------------------------------------------ how it ends */

    function finish(side, how) {
        const node = sides[side];
        const body = bodies[side];
        const img = [node.querySelector('[data-art]'), node.querySelector('.xd-ask')].find((art) => art && !art.hidden);
        const back = -ahead(side);
        node.classList.add('down');
        if (how === 'fall' && wet()) how = 'sink';
        if (how === 'flat' && wet()) how = 'sink';
        // It tips over around its own middle, then drops until its side rests on the sand. One that is wider than tall would stand on its
        // nose then, so it rolls over onto its back.
        const rolls = img.offsetWidth > img.offsetHeight;
        const height = (img.offsetHeight - img.offsetWidth) / 2;
        if (how === 'fall') body.style.transformOrigin = `50% calc(100% - ${img.offsetHeight / 2}px)`;
        if (how === 'sink') body.style.transformOrigin = '50% 50%';
        if (how === 'flat') body.style.transformOrigin = '50% 100%';
        const frames = {
            launch: [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.88 }, { transform: `translate(${115 * back}%, -190%) rotate(${1080 * back}deg) scale(.08)`, opacity: 0 }],
            sink: [{ transform: 'none' }, { transform: `translateY(-10%) rotate(${180 * back}deg)` }],
            flat: [{ transform: 'none' }, { transform: 'scale(1.32, .07)', offset: 0.3 }, { transform: 'scale(1.2, .2)', offset: 0.55 }, { transform: 'scale(1.28, .1)' }],
            fall: rolls ? [{ transform: 'none' }, { transform: `translate(${5 * back}%, -16%) rotate(${100 * back}deg)`, offset: 0.5 }, { transform: `translate(${8 * back}%, 0) rotate(${180 * back}deg)` }] : [{ transform: 'none' }, { transform: `translate(${5 * back}%, ${height * 0.4 - 26}px) rotate(${42 * back}deg)`, offset: 0.42 }, { transform: `translate(${8 * back}%, ${height}px) rotate(${90 * back}deg)` }]
        }[how];
        const duration = { launch: 850, sink: 620, flat: 420, fall: 620 }[how];
        body.animate(frames, { duration: still ? 1 : duration, easing: 'cubic-bezier(.3,.1,.5,1)', fill: 'forwards' });
        if (how === 'launch' && !still) {
            setTimeout(() => drop({ x: side === 'you' ? 8 : 92, y: 30, text: '✨', className: 'xd-emoji', css: 'font-size:2.2rem' },
                [{ transform: 'translate(-50%,-50%) scale(0)' }, { transform: 'translate(-50%,-50%) scale(1.3) rotate(40deg)', offset: 0.4 }, { transform: 'translate(-50%,-50%) scale(0) rotate(90deg)' }], { duration: 520 }), 760);
        }
    }
    function won(side, { tired = false } = {}) {
        sides[side].classList.add('won');
        sides[side].classList.toggle('tired', tired);
    }

    let settling = 0;
    function stamp(text, grade, yours) {
        const node = $('[data-stamp]');
        node.textContent = text;
        if (yours) {
            const line = document.createElement('small');
            line.textContent = yours;
            node.append(line);
        }
        node.className = `xd-stamp g-${grade}`;
        node.style.setProperty('--n', Math.max(text.length, wide(text) / 0.47).toFixed(1));
        node.hidden = false;
        // It lands big, then shrinks up under the health bars so you can see who's still standing.
        clearTimeout(settling);
        settling = setTimeout(() => node.classList.add('settle'), still ? 0 : 950);
        if (!still) node.animate([{ transform: 'scale(3.2)', opacity: 0 }, { transform: 'scale(.92)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 300, easing: 'ease-in' });
    }

    // Phones going off in the stands.
    function cameras(count) {
        for (let i = 0; i < count; i += 1) {
            drop({ x: rand(3, 97), y: rand(16, 46), className: 'xd-dot xd-camera' }, [
                { transform: 'translate(-50%,-50%) scale(0)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.3 }, { transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 }
            ], { duration: rand(140, 260), delay: rand(0, 1500), fill: 'backwards' });
        }
    }
    function confetti(count) {
        const colors = ['#ffc933', '#fff3c4', '#ff5a3c', '#ffffff', '#f6a400'];
        for (let i = 0; i < count; i += 1) {
            const width = rand(5, 10);
            drop({ x: rand(0, 100), y: -4, className: 'xd-paper', css: `width:${width}px;height:${width * 1.7}px;background:${colors[i % colors.length]}` }, [
                { transform: `rotate(${rand(0, 360)}deg)`, opacity: 1 },
                { opacity: 1, offset: 0.8 },
                { transform: `translate(${rand(-70, 70)}px, ${pit.offsetHeight * rand(0.75, 1.1)}px) rotate(${rand(400, 1200)}deg) rotateX(${rand(400, 1400)}deg)`, opacity: 0 }
            ], { duration: rand(1300, 2600), delay: rand(0, 450), easing: 'cubic-bezier(.3,.5,.6,1)', fill: 'backwards' });
        }
    }

    /* ------------------------------------------------------------ talking */

    // Keep the speaker and the tail together, even as the keyboard and the
    // weight label appear. Measure the unanimated picture, never a frame of
    // its entrance or float. The independent weight scale still works.
    let quiet = 0;
    const speaker = sides.them;
    const picture = speaker.querySelector('[data-art]');
    const tag = $('[data-tag="them"]');
    const body = bodies.them;
    function fitSpeech() {
        if (speech.hidden || !speaker.offsetWidth) return;
        const width = speaker.offsetWidth;
        speech.style.left = `${speaker.offsetLeft + width / 2}px`;
        // Include the peak of the pop in the available width.
        speech.style.maxWidth = `${Math.floor((width - 10) / 1.06)}px`;
        const first = Math.max(56, tag.getBoundingClientRect().bottom - pit.getBoundingClientRect().top) + 4;
        const gap = speech.offsetHeight + 12;
        const floor = speaker.offsetTop + speaker.offsetHeight;
        const h = picture.offsetHeight;
        const rest = floor - (wet() ? (speaker.offsetHeight + h) / 2 : h);
        const rise = wet() ? h * .05 + picture.offsetWidth * .014 : h * .018;
        const scale = Math.min(1, Math.max(1, floor - first - gap) / Math.max(1, h + rise));
        const top = Math.max(first, rest - rise - gap);
        speech.style.top = `${top}px`;
        body.style.transformOrigin = `50% ${rest - speaker.offsetTop}px`;
        body.style.scale = String(scale);
        body.style.translate = `0 ${top + gap + rise * scale - rest}px`;
    }
    const speechSize = window.ResizeObserver && new ResizeObserver(fitSpeech);
    function speak(text, ms = 3600) {
        clearTimeout(quiet);
        speechSize?.disconnect();
        speech.textContent = text || '';
        speech.hidden = !text;
        if (!text) {
            body.style.scale = body.style.translate = body.style.transformOrigin = '';
            return;
        }
        fitSpeech();
        for (const node of [speaker, picture, tag, speech]) speechSize?.observe(node);
        if (!still) speech.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1.06)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 240, easing: 'ease-out' });
        quiet = setTimeout(() => speak(''), ms);
    }

    // The live chat: new lines push the old ones up and out.
    function post({ img, name, text }) {
        const line = document.createElement('li');
        const face = document.createElement('img');
        Object.assign(face, { src: img, alt: '', width: 32, height: 32 });
        const words = document.createElement('p');
        const who = document.createElement('b');
        who.textContent = name;
        words.append(who, text);
        line.append(face, words);
        chat.append(line);
        while (chat.children.length > 9) chat.firstElementChild.remove();
        if (!still) line.animate([{ transform: 'translateY(100%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,1.2,.4,1)' });
    }

    // Reactions float up beside the chat.
    function react(faces, count) {
        if (still) return;
        for (let i = 0; i < count; i += 1) {
            const node = document.createElement('i');
            node.textContent = faces[Math.floor(Math.random() * faces.length)];
            node.style.right = `${rand(4, 36)}px`;
            $('[data-react]').append(node);
            const sway = rand(-16, 16);
            node.animate([
                { transform: 'translateY(30px) scale(.4)', opacity: 0 },
                { transform: `translate(${sway}px, -40px) scale(1)`, opacity: 1, offset: 0.25 },
                { transform: `translate(${-sway}px, -${rand(110, 150)}px) scale(1)`, opacity: 1, offset: 0.7 },
                { transform: `translate(${sway * 0.4}px, -${rand(180, 220)}px) scale(.9)`, opacity: 0 }
            ], { duration: rand(1500, 2300), delay: i * rand(60, 130), easing: 'linear', fill: 'backwards' }).onfinish = () => node.remove();
        }
    }

    function reset() {
        clearTimeout(settling);
        hush(false);
        speak('');
        goal(false);
        fx.replaceChildren();
        chat.replaceChildren();
        $('[data-stamp]').hidden = true;
        for (const side of ['you', 'them']) {
            sides[side].classList.remove('won', 'down', 'tired');
            bodies[side].getAnimations().forEach((animation) => animation.cancel());
            bodies[side].style.transformOrigin = '';
        }
    }

    return { sides, health, goal, damage, emoji, burst, impact, freeze, hush, enter, lunge, charge, finish, won, stamp, cameras, confetti, speak, post, react, reset, other };
}
