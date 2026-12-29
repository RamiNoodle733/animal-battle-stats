// Pictures that move, without a player (components/Film.astro). The still picture stands there first, then its short silent film runs over it,
// then the next one in sight has its turn, so only one moves at a time. A film is fetched when its turn comes: never before somebody can see
// it, and not at all for somebody who doesn't want things to move or is saving data. It's fetched whole and played from memory, because our
// host can't send an iPhone a film in pieces (edge/media.cjs).
const STILL = 1100; // how long the picture stands first, in ms
const calm = () => {
    const { saveData = false, effectiveType = '' } = navigator.connection || {};
    return matchMedia('(prefers-reduced-motion: reduce)').matches || saveData || /2g/.test(effectiveType);
};

export function takeTurns(boxes) {
    const inSight = new Set();
    const films = new Map();
    const broken = new Set();
    let now = null;
    let timer = 0;

    async function make(box) {
        const file = import.meta.env.ROBLOX_DUEL && box.dataset.film;
        const video = document.createElement('video');
        video.muted = true;
        for (const [name, value] of Object.entries({ muted: '', playsinline: '', disablepictureinpicture: '', disableremoteplayback: '', 'aria-hidden': 'true', tabindex: '-1' })) video.setAttribute(name, value);
        video.addEventListener('playing', () => { if (now === box) box.classList.add('is-running'); });
        video.addEventListener('ended', () => { if (now === box) next(); });
        const answer = await fetch(box.dataset.film);
        if (!answer.ok) throw new Error(`film ${answer.status}`);
        if (file && box.dataset.film !== file) return null;
        video.src = URL.createObjectURL(await answer.blob());
        box.append(video);
        return video;
    }
    function rest() {
        clearTimeout(timer);
        now?.classList.remove('is-running');
        now?.querySelector('video')?.pause();
        now = null;
    }
    function start(box, still = STILL) {
        if ((import.meta.env.ROBLOX_DUEL && !box.dataset.film) || now === box || broken.has(box) || document.hidden || calm()) return;
        rest();
        now = box;
        if (!films.has(box)) {
            films.set(box, make(box));
            films.get(box).catch(() => broken.add(box));
        }
        timer = setTimeout(async () => {
            try {
                const video = await films.get(box);
                if (now !== box) return;
                video.currentTime = 0;
                await video.play();
            } catch {
                // It didn't come, or the phone is saving its battery: the picture stays.
                if (now !== box) return;
                broken.add(box);
                next();
            }
        }, still);
    }
    // The one after the one that ran, out of those somebody sees. Alone it starts again.
    function next() {
        const last = now;
        rest();
        const ready = boxes.filter((box) => inSight.has(box) && !broken.has(box));
        if (ready.length) start(ready[(ready.indexOf(last) + 1) % ready.length]);
    }

    const eyes = new IntersectionObserver((list) => {
        for (const { target, intersectionRatio } of list) inSight[intersectionRatio > .59 ? 'add' : 'delete'](target);
        if (!now || !inSight.has(now)) next();
    }, { threshold: .6 });
    for (const box of boxes) {
        eyes.observe(box);
        (box.closest('a') || box).addEventListener('pointerenter', ({ pointerType }) => { if (pointerType === 'mouse' && inSight.has(box)) start(box, 120); });
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) rest(); else next(); });
    // The pictures were changed for others: their films are fetched anew.
    return { again() { rest(); films.clear(); broken.clear(); next(); } };
}
