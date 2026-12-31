// Sound effects, synthesized with Web Audio: no music, and no files but a lion's real roar (play()). No notes, chimes, bells,
// beeps or jingles either: every sound is noise or a falling thud, like things in the real world
// (a knock, a rustle, a whoosh, a punch, a stomp, a gorilla beating its chest). Off switch persists
// in localStorage; nothing plays until the first click/tap unlocks audio.

const STORAGE_KEY = 'abs-sfx';
let context = null;
let master = null;
let unlocked = false;
let enabled = true;
try { enabled = localStorage.getItem(STORAGE_KEY) !== 'off'; } catch { enabled = true; }

function audio() {
    if (!enabled || !unlocked) return null;
    // The engine is built by warm(), after the first tap has been drawn: until then there is no sound.
    if (!context) { warm(); return null; }
    if (context.state === 'suspended') context.resume();
    return context;
}

// Starting the audio engine takes long enough on a phone to make a tap feel late (up to 0.4 seconds on the first page
// of a visit), so it never happens inside one: the first tap asks for it once the finger is up again, and it is built
// when that tap is on screen and the page has a moment. The price is that the very first tap of a page is silent.
let warming = false;
function warm() {
    if (warming || context || !enabled) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    warming = true;
    const build = () => {
        context = new AudioContextClass();
        master = context.createGain();
        master.gain.value = 0.32;
        const compressor = context.createDynamicsCompressor();
        master.connect(compressor);
        compressor.connect(context.destination);
        warming = false;
    };
    requestAnimationFrame(() => setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(build, { timeout: 300 }) : build()), 0));
}

// A falling sine over a fraction of a second: the body of a knock, punch or footstep, never a held note.
function thump({ from = 160, to = 55, duration = 0.12, volume = 0.3, delay = 0 }) {
    const ctx = audio();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
}

function noise({ duration = 0.2, volume = 0.2, from = 800, to = null, q = 0.8, type = 'bandpass', delay = 0, attack = 0.01 }) {
    const ctx = audio();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, start);
    if (to) filter.frequency.exponentialRampToValueAtTime(to, start + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(attack, duration * 0.9));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter).connect(gain).connect(master);
    source.start(start);
    source.stop(start + duration + 0.02);
}

let lastTick = 0;

// A phone in the hand feels a blow too, where it can (Android). Not with the sound switched off, and not for people who asked
// for less motion.
const still = matchMedia('(prefers-reduced-motion: reduce)');
export function buzz(pattern) { if (enabled && !still.matches && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern); }

export const sfx = {
    // Short, unpitched bursts. A skipped drive never leaves a motor playing.
    engine(speed) {
        noise({ duration: .18, volume: .32 + speed * .3, from: 150 + speed * 220, to: 90, type: 'lowpass', attack: .018 });
        thump({ from: 68 + speed * 36, to: 34, duration: .095, volume: .1 + speed * .12 });
    },
    brake() {
        noise({ duration: .42, from: 2100, to: 250, q: .55, volume: .27, attack: .05 });
        thump({ from: 110, to: 34, duration: .23, volume: .38, delay: .06 });
    },
    sputter() {
        for (const delay of [0, .1, .27]) {
            noise({ duration: .17, volume: .4, from: 470, to: 105, type: 'lowpass', delay });
            thump({ from: 86, to: 37, duration: .09, volume: .24, delay });
        }
    },
    grain() { noise({ duration: .014, volume: .16, from: 5200, type: 'highpass', q: .7, attack: .002 }); },
    knock() {
        thump({ from: 200, to: 95, duration: .06, volume: .3 });
        noise({ duration: .03, volume: .16, from: 1500, q: 1, attack: .002 });
    },
    pebble() {
        noise({ duration: .03, volume: .3, from: 4300, q: 3, attack: .002 });
        noise({ duration: .02, volume: .2, from: 7000, type: 'highpass', q: .7, attack: .002 });
    },
    drop() {
        noise({ duration: .035, volume: .2, from: 2700, q: 2.4, attack: .002 });
        thump({ from: 260, to: 140, duration: .04, volume: .12 });
    },
    prizeHit() {
        thump({ from: 170, to: 50, duration: .16, volume: .55 });
        noise({ duration: .09, volume: .32, from: 1700, type: 'lowpass', q: 1, attack: .002 });
    },
    slam() {
        thump({ from: 115, to: 30, duration: .5, volume: .95 });
        noise({ duration: .3, volume: .55, from: 1000, type: 'lowpass', q: 1, to: 120, attack: .002 });
        noise({ duration: .03, volume: .3, from: 4200, type: 'highpass', q: 1, attack: .002 });
    },
    // hover: a tiny dry click, like a twig
    tick() {
        const now = performance.now();
        if (now - lastTick < 45) return;
        lastTick = now;
        noise({ duration: 0.012, volume: 0.05, from: 5000, type: 'highpass', q: 0.7, attack: 0.002 });
    },
    // a knock on wood
    select() {
        thump({ from: 190, to: 95, duration: 0.07, volume: 0.22 });
        noise({ duration: 0.035, volume: 0.1, from: 1300, q: 1.2, attack: 0.002 });
    },
    // a soft swish away
    back() { noise({ duration: 0.16, volume: 0.12, from: 2800, to: 600, q: 0.9, attack: 0.02 }); },
    // a leaf rustle
    tab() {
        noise({ duration: 0.05, volume: 0.08, from: 3400, q: 1.5, attack: 0.004 });
        noise({ duration: 0.04, volume: 0.05, from: 2600, q: 1.5, delay: 0.03, attack: 0.004 });
    },
    whoosh() { noise({ duration: 0.32, volume: 0.22, from: 400, to: 4200, q: 0.9 }); },
    // a card flipping over
    flip() {
        noise({ duration: 0.12, volume: 0.14, from: 2400, to: 900, q: 1.2 });
        noise({ duration: 0.02, volume: 0.07, from: 5000, type: 'highpass', delay: 0.06, attack: 0.002 });
    },
    // a punch landing
    hit() {
        buzz(18);
        thump({ from: 170, to: 55, duration: 0.15, volume: 0.36 });
        noise({ duration: 0.08, volume: 0.22, from: 1700, type: 'lowpass' });
        noise({ duration: 0.015, volume: 0.1, from: 4500, type: 'highpass', attack: 0.002 });
    },
    // a heavy punch
    crit() {
        buzz(38);
        thump({ from: 150, to: 40, duration: 0.3, volume: 0.46 });
        noise({ duration: 0.18, volume: 0.3, from: 2600, to: 600, type: 'lowpass' });
        noise({ duration: 0.02, volume: 0.14, from: 4000, type: 'highpass', attack: 0.002 });
    },
    impact() {
        thump({ from: 110, to: 32, duration: 0.5, volume: 0.55 });
        noise({ duration: 0.35, volume: 0.35, from: 900, to: 120, type: 'lowpass' });
    },
    // a knockout: a deep thud and the ground rumbling
    ko() {
        buzz([55, 45, 120]);
        thump({ from: 100, to: 28, duration: 0.6, volume: 0.5 });
        noise({ duration: 0.5, volume: 0.3, from: 1200, to: 80, type: 'lowpass' });
        noise({ duration: 1.1, volume: 0.12, from: 260, to: 60, type: 'lowpass', delay: 0.08, attack: 0.1 });
    },
    // a win: a gorilla beating its chest
    win() {
        [0, 0.11, 0.22, 0.33].forEach((delay, index) => {
            thump({ from: 140, to: 75, duration: 0.1, volume: index % 2 ? 0.3 : 0.38, delay });
            noise({ duration: 0.06, volume: 0.12, from: 450, type: 'lowpass', delay });
        });
    },
    // a loss: the air going out, then a fall into the dirt
    lose() {
        noise({ duration: 0.45, volume: 0.14, from: 1600, to: 250, q: 0.9, attack: 0.04 });
        thump({ from: 90, to: 45, duration: 0.18, volume: 0.3, delay: 0.36 });
        noise({ duration: 0.2, volume: 0.1, from: 500, type: 'lowpass', delay: 0.36 });
    },
    // BattlePoints: pebbles knocking together
    coin() {
        [0, 0.06, 0.11].forEach((delay, index) => noise({ duration: 0.025, volume: index === 2 ? 0.06 : 0.1, from: 2600, q: 2, delay, attack: 0.002 }));
    },
    // something didn't work: a dull bump
    error() {
        thump({ from: 120, to: 70, duration: 0.1, volume: 0.28 });
        noise({ duration: 0.08, volume: 0.12, from: 500, type: 'lowpass' });
    },
    // a stomp for each count
    countdown() {
        thump({ from: 90, to: 45, duration: 0.16, volume: 0.42 });
        noise({ duration: 0.1, volume: 0.14, from: 300, type: 'lowpass' });
    },
    // one beat of a heart in a quiet arena: two soft thuds
    heartbeat() {
        thump({ from: 78, to: 40, duration: 0.16, volume: 0.5 });
        thump({ from: 66, to: 34, duration: 0.2, volume: 0.36, delay: 0.19 });
    },
    // the whole crowd at once: a rush of air that swells and dies away
    roar() {
        noise({ duration: 1.7, volume: 0.2, from: 520, to: 880, q: 0.6, attack: 0.22 });
        noise({ duration: 1.3, volume: 0.1, from: 1900, to: 1100, q: 0.7, delay: 0.08, attack: 0.3 });
    },
    // knocked clean out of the arena: wind fading into the distance
    fling() { noise({ duration: 0.95, volume: 0.17, from: 3400, to: 420, q: 1.1, attack: 0.03 }); },
    // go: a rush of air and a stomp
    go() {
        noise({ duration: 0.35, volume: 0.2, from: 500, to: 2600, q: 0.9, attack: 0.05 });
        thump({ from: 140, to: 40, duration: 0.3, volume: 0.45 });
    }
};

// A real sound out of a file: a lion, not something made up. load() fetches it, so that it's there in the moment it's needed.
const files = new Map();
export const load = (address) => files.get(address) || files.set(address, fetch(address).then((response) => response.arrayBuffer()).catch(() => { files.delete(address); return null; })).get(address);
export async function play(address, volume = 1) {
    const ctx = audio();
    if (!ctx) return;
    try {
        const data = await load(address);
        if (!data) return;
        // Decoding empties what it's given.
        if (data instanceof ArrayBuffer) files.set(address, ctx.decodeAudioData(data.slice(0)));
        const source = ctx.createBufferSource();
        source.buffer = await files.get(address);
        const gain = ctx.createGain();
        gain.gain.value = volume;
        source.connect(gain).connect(master);
        source.start();
    } catch { files.set(address, Promise.resolve(null)); /* this browser can't read the file */ }
}

export function isSoundOn() { return enabled; }

export function setSound(on) {
    enabled = Boolean(on);
    try { localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off'); } catch { /* private mode */ }
    document.dispatchEvent(new CustomEvent('abs:sound', { detail: enabled }));
    if (enabled) sfx.select();
}

function unlock() {
    if (unlocked) return;
    unlocked = true;
    warm();
}
// Not when the finger goes down: its click comes up to a tenth of a second later and would wait for the engine.
window.addEventListener('click', unlock, { once: true, capture: true });
window.addEventListener('keyup', unlock, { once: true, capture: true });

export function shake(element = document.querySelector('.screen'), strength = 1) {
    if (!element || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    element.animate([
        { transform: 'translate(0, 0)' },
        { transform: `translate(${-6 * strength}px, ${3 * strength}px)` },
        { transform: `translate(${5 * strength}px, ${-4 * strength}px)` },
        { transform: `translate(${-3 * strength}px, ${2 * strength}px)` },
        { transform: 'translate(0, 0)' }
    ], { duration: 320, easing: 'ease-out' });
}
