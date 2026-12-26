// Timers that stand still while the game is held. build.mjs puts these in place of the browser's own in every file of the
// game (esbuild's inject), so a fight stops in the middle of a hit and goes on from there. YouTube asks for exactly that.
const own = { set: window.setTimeout.bind(window), clear: window.clearTimeout.bind(window), frame: window.requestAnimationFrame.bind(window), unframe: window.cancelAnimationFrame.bind(window) };
const timers = new Map(); // id -> { run, left, every, since, real }
const frames = new Map(); // id -> { run, real }
let last = 0;
let held = 0; // since when, or 0
let away = 0; // milliseconds held so far
let moving = []; // the animations that were running

function arm(id) {
    const timer = timers.get(id);
    timer.since = performance.now();
    timer.real = own.set(() => {
        if (timer.every === null) timers.delete(id);
        else { timer.left = timer.every; arm(id); }
        timer.run();
    }, timer.left);
}
function add(run, ms, every) {
    const id = (last += 1);
    timers.set(id, { run, left: Math.max(0, Number(ms) || 0), every });
    if (!held) arm(id);
    return id;
}
function draw(id) { frames.get(id).real = own.frame((time) => { const { run } = frames.get(id); frames.delete(id); run(time); }); }

export const setTimeout = (run, ms, ...more) => add(() => run(...more), ms, null);
export const setInterval = (run, ms, ...more) => add(() => run(...more), ms, Math.max(4, Number(ms) || 0));
export function clearTimeout(id) {
    own.clear(timers.get(id)?.real);
    timers.delete(id);
}
export const clearInterval = clearTimeout;
export function requestAnimationFrame(run) {
    const id = (last += 1);
    frames.set(id, { run });
    if (!held) draw(id);
    return id;
}
export function cancelAnimationFrame(id) {
    own.unframe(frames.get(id)?.real);
    frames.delete(id);
}

// Milliseconds the game has really run.
export const clock = () => (held || performance.now()) - away;

export function hold(on) {
    if (on === Boolean(held)) return;
    if (on) {
        held = performance.now();
        for (const timer of timers.values()) {
            own.clear(timer.real);
            timer.left = Math.max(0, timer.left - (held - timer.since));
        }
        for (const { real } of frames.values()) own.unframe(real);
        moving = document.getAnimations().filter((animation) => animation.playState === 'running');
        for (const animation of moving) animation.pause();
        return;
    }
    away += performance.now() - held;
    held = 0;
    for (const animation of moving) animation.play();
    moving = [];
    for (const id of timers.keys()) arm(id);
    for (const id of frames.keys()) draw(id);
}
