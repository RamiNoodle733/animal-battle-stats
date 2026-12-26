// The picture of somebody's own tier list (scripts/tier-maker.js): what it is about, the six tiers with the real photos, the address. Made for a
// phone and a group chat: 1080 × 1350.
import { LETTERS } from '../lib/my-tiers.mjs';

const [WIDE, HIGH] = [1080, 1350];
const load = (src) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src; });

// tiers: six rows of { name, src }, S first.
export async function draw({ title, tiers }) {
    const canvas = Object.assign(document.createElement('canvas'), { width: WIDE, height: HIGH });
    const ctx = canvas.getContext('2d');
    const big = (size) => `900 ${size}px "Big Shoulders Display"`;
    await document.fonts.load(big(90), title);
    const photos = await Promise.all(tiers.map((row) => Promise.all(row.map(({ src }) => load(src)))));
    const styles = getComputedStyle(document.documentElement);
    const text = (words, x, y, size, fill) => { ctx.font = big(size); ctx.fillStyle = fill; ctx.textAlign = 'center'; ctx.fillText(words, x, y); };
    ctx.fillStyle = '#15110e';
    ctx.fillRect(0, 0, WIDE, HIGH);
    text(title, WIDE / 2, 108, 104, '#fff');

    // As many in a line as it takes for all of them to fit between the title and the address.
    const [left, label, top, bottom, gap] = [28, 132, 148, 1262, 8];
    const [wide, high] = [WIDE - left * 2 - label - 12, bottom - top - gap * (LETTERS.length - 1)];
    const linesAt = (across) => tiers.map((row) => Math.max(1, Math.ceil(row.length / across)));
    let across = 5;
    while (linesAt(across).reduce((sum, one) => sum + one, 0) * (wide / across) * .74 > high) across += 1;
    const lines = linesAt(across), cell = wide / across, line = high / lines.reduce((sum, one) => sum + one, 0);
    const named = cell > 104 ? 30 : 0; // smaller than that nobody can read it
    let y = top;
    for (const [tier, row] of photos.entries()) {
        const tall = lines[tier] * line;
        ctx.fillStyle = '#241d18';
        ctx.fillRect(left, y, WIDE - left * 2, tall);
        ctx.fillStyle = styles.getPropertyValue(`--tier-${LETTERS[tier].toLowerCase()}`).trim() || '#8a909c';
        ctx.fillRect(left, y, label, tall);
        text(LETTERS[tier], left + label / 2, y + tall / 2 + 36, 104, '#17110a');
        for (const [at, img] of row.entries()) {
            const room = [cell - 10, line - 12 - named], fits = Math.min(room[0] / img.naturalWidth, room[1] / img.naturalHeight, 1.25);
            const [w, h] = [img.naturalWidth * fits, img.naturalHeight * fits];
            const [middle, up] = [left + label + 6 + (at % across + .5) * cell, y + Math.floor(at / across) * line];
            ctx.drawImage(img, middle - w / 2, up + 6 + (room[1] - h) / 2, w, h);
            if (!named) continue;
            const { name } = tiers[tier][at];
            ctx.font = big(27);
            text(name, middle, up + line - 9, Math.min(27, 27 * (cell - 8) / ctx.measureText(name).width), '#cfd3da');
        }
        y += tall + gap;
    }
    text('Make yours: animalbattlestats.com/tier-list', WIDE / 2, 1322, 46, '#ffd34d');
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', .9));
    return new File([blob], 'my-animal-tier-list.jpg', { type: 'image/jpeg' });
}
