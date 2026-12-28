export const LIMIT = 5000;
export const coinCount = turn => 10 + turn % 3 * 4;
export const flightTime = count => 1390 + (count - 1) * (28 + 62);
export const frameBudget = (count, frames, ms) => ms >= 300 && frames * 1000 < 50 * ms ? Math.ceil(count / 2) : count;

export const squareBeats = () => Array.from({ length: 7 }, (_, i) => ({ step: 'square', at: (i + 1) * 92, index: i }));
export const landing = at => [{ step: 'place', at }, { step: 'impact', at: at + 225 }];

// Leave room for a full bar, the badge landing and the tail of the last knock.
export function sequence(coins) {
    const squares = squareBeats();
    const burst = squares.at(-1).at + 190;
    const place = Math.min(burst + flightTime(coins) + 160, LIMIT - 225 - 420 - 340 - 260 - 26 * 25 - 420);
    const rows = place + 225 + 420;
    return [...squares, { step: 'coins', at: burst }, ...landing(place), { step: 'rows', at: rows },
        { step: 'level', at: rows + 340 + 260 }, { step: 'done', at: LIMIT }];
}

// One clock for the whole reveal, even when the server answers between beats.
export function playSequence(steps, show, instant, clock = globalThis) {
    const timers = [];
    let ended = false;
    function finish(skipped = true) {
        if (ended) return;
        ended = true;
        for (const id of timers) clock.clearTimeout(id);
        show({ step: 'done', skipped });
    }
    if (instant) finish();
    else for (const beat of steps) {
        timers.push(clock.setTimeout(() => {
            if (beat.step === 'done') finish(false);
            else if (!ended) show(beat);
        }, beat.at));
    }
    return finish;
}
