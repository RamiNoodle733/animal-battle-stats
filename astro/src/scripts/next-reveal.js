import { say, tongue, one } from '../lib/tongue.mjs';
import { LOOK, NEXT } from '../lib/next-pay.mjs';
import { escapeHtml as esc } from './site.js';
import { isSoundOn, sfx } from './sfx.js';

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
export async function answerFor(day) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 5000);
    try {
        const response = await fetch(`/api/next/${day}`, { headers: { 'X-Clock': String(new Date().getTimezoneOffset()) }, signal: stop.signal });
        const answer = response.ok && await response.json();
        return answer?.began && answer.day === day ? answer : null;
    } catch { return null; }
    finally { clearTimeout(timer); }
}

// Each wider view lies under the last, scaled about the same point as in Way Too Close.
async function zoom(view, { day, x, y, r }, still, here) {
    const frames = Array.from({ length: 6 }, (_, index) => {
        const img = new Image(800, 600);
        img.alt = '';
        img.style.zIndex = 6 - index;
        img.src = `/api/next/${day}/${index + 1}.webp?clock=${new Date().getTimezoneOffset()}`;
        img.hidden = index !== 0;
        return img;
    });
    view.replaceChildren(...frames);
    const width = view.clientWidth;
    const height = view.clientHeight;
    const scale = Math.min(width / 800, height / 600);
    const cover = (span, size, point) => 1 + (span / (size * scale) - 1) / (2 * Math.max(.05, Math.min(point, 1 - point)));
    const close = Math.max(cover(width, 800, x), cover(height, 600, y));
    for (const img of frames) {
        img.style.width = 800 * scale + 'px';
        img.style.height = 600 * scale + 'px';
        img.style.left = (width - 800 * scale) / 2 + 'px';
        img.style.top = (height - 600 * scale) / 2 + 'px';
        img.style.transformOrigin = x * 100 + '% ' + y * 100 + '%';
    }
    const draw = (z) => {
        const near = Math.floor(z);
        const crop = close ** (1 - z / 5);
        frames.forEach((img, index) => {
            img.hidden = index !== near && index !== near + 1;
            if (!img.hidden) img.style.transform = `scale(${crop * r ** (index - z)})`;
        });
    };
    if (!still) {
        draw(0);
        const loaded = await Promise.race([Promise.all(frames.map((img) => img.decode())).then(() => true).catch(() => false), pause(4000)]);
        if (loaded && here()) {
            const start = performance.now();
            await new Promise((done) => {
                function step(now) {
                    if (!here()) return done();
                    const t = Math.max(0, Math.min(1, (now - start) / 3000));
                    draw(5 * (1 - Math.cos(Math.PI * t)) / 2);
                    if (t < 1) requestAnimationFrame(step); else done();
                }
                requestAnimationFrame(step);
            });
            await pause(180);
        }
    }
    draw(5);
}

export async function reveal({ root, answer, animals, guess, owed, today, still, payment, here }) {
    const $ = (key) => root.querySelector(`[data-no-${key}]`);
    const { animal, day, at, arena } = answer;
    const who = animals.get(animal);
    const current = day === today;
    const first = current && at === 0;
    const play = root.querySelector('[data-play]');
    const card = $('card');
    const sign = $('sign');
    const show = (paid) => {
        const right = paid?.right ?? (animal === guess);
        const { coins, xp } = paid || (right ? NEXT.right : NEXT.tried);
        const name = (slug) => tongue() === 'en' ? animals.get(slug).n.toLowerCase() : animals.get(slug).n;
        $('answer').textContent = right ? say('You called it!') : say('It was {animal}. You said {guess}.', { animal: one(name(animal)), guess: name(paid?.guess || guess) });
        $('value').textContent = `+${coins} BP\n+${xp} XP`;
        $('value').hidden = !paid && (paid === false || !owed());
        card.classList.toggle('wrong', !right);
        return right;
    };
    document.body.classList.add('xd-revealing');
    $('reveal').hidden = false;
    $('reveal').classList.toggle('past', !current);
    $('at').textContent = current ? say('Fight {n} of 7', { n: at + 1 }) : '';
    play.disabled = true;
    const thumbnail = card.querySelector('img');
    thumbnail.onerror = () => { thumbnail.hidden = true; };
    thumbnail.src = `/api/next/${day}/${LOOK}.webp?clock=${new Date().getTimezoneOffset()}`;
    if (arena === 'water') for (const part of root.querySelectorAll('.nr-back [data-water]')) part[part.localName === 'img' ? 'src' : 'srcset'] = part.dataset.water;
    if (current) {
        $('art').onerror = () => { $('art').onerror = null; $('art').src = who.i; };
        $('art').src = who.m;
    }
    let paid;
    payment.then((result) => {
        paid = result;
        if (here() && !card.hidden && paid !== undefined) show(paid);
    });
    await zoom($('camera'), answer, still, here);
    if (!here()) return;
    $('camera').hidden = current;
    $('art').hidden = !current;
    $('who').textContent = who.n;
    if (isSoundOn()) sfx.hit();
    const right = show(paid);
    card.hidden = false;
    if (!still) card.animate?.([{ transform: 'translateY(-12px) scale(.92)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 270, easing: 'ease-out' });
    sign.hidden = Boolean(window.ABS_USER || window.ABS_UNSURE) || !owed();
    sign.textContent = say('Make a free account and they’re yours.');
    sign.href = '/signup?returnTo=' + encodeURIComponent(location.pathname + location.search);
    $('question').hidden = !first;
    if (first) $('question').innerHTML = say('Name an animal that <b>barely</b> beats {animal}', { animal: one(esc(who.n)) });
    root.querySelector('[data-play-text]').textContent = say(first ? 'Fight it' : 'Play today’s fights');
    play.disabled = false;
    return right;
}
