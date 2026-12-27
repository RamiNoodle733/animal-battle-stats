// One camera for the game and the saved picture. All x coordinates are centres, y is the common ground.
// A guess stays at its own scale alongside the answer, so leave room for the larger of the two.
export function fit(width, height, ref, one, factor, guess = 0) {
    const largest = Math.max(factor, guess);
    const gap = width * .045;
    const span = ref.w + one.w * largest;
    const scale = Math.min((width * .94 - gap) / span, height * .95 / Math.max(ref.h, one.h * largest));
    const left = (width - span * scale - gap) / 2;
    const x = left + ref.w * scale / 2;
    const right = width - left - one.w * largest * scale / 2;
    return { x, right, scale };
}
